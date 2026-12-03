"use client";
import { useRef, useState } from "react";
import { ClipboardMinus } from "lucide-react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/shared/form-field";
import { InventoryItemCombobox } from "./InventoryItemCombobox";
import type { InventoryItem, StockDailyEntry } from "@/types/domain";
import type { DailyEntryInput } from "@/services/api/types";
import {
  convertDailyEntryUnits,
  formatStockSubUnitDetail,
  getDailyUnitConfig,
  round,
  splitBaseQtyToDailyUnits,
} from "@/lib/calculations";
import { getBusinessDateIST } from "@/lib/format";
import { qty } from "./shared";
import { ApiError } from "@/types/api";

const nonNegativeQty = z.number().finite().min(0, "Must be 0 or more");

const schema = z
  .object({
    business_date: z.string().min(1, "Select a business date"),
    inventory_item_id: z.string().min(1, "Select a stock item"),
    used_qty: nonNegativeQty,
    used_loose_qty: nonNegativeQty,
    wasted_qty: nonNegativeQty,
    wasted_loose_qty: nonNegativeQty,
    notes: z.string().max(255),
  })
  .refine(
    (v) =>
      v.used_qty + v.used_loose_qty + v.wasted_qty + v.wasted_loose_qty > 0,
    {
      path: ["used_qty"],
      message: "Enter a quantity used or wasted.",
    },
  );

type Values = z.infer<typeof schema>;

const toNumberOrZero = (val: unknown) => {
  if (val === "" || val == null) return 0;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : 0;
};

export function DailyStockLessCard({
  items,
  editingEntry,
  onSubmit,
  onCancel,
  embedded = false,
  pending,
}: {
  items: InventoryItem[];
  editingEntry?: StockDailyEntry | null;
  onSubmit: (v: DailyEntryInput) => Promise<void>;
  onCancel?: () => void;
  embedded?: boolean;
  pending: boolean;
}) {
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<DailyEntryInput | null>(null);
  const lock = useRef(false);
  const initialItem = editingEntry
    ? items.find((i) => i.id === editingEntry.inventory_item_id)
    : undefined;
  const initialCfg = getDailyUnitConfig(initialItem);
  const initialUsed = editingEntry
    ? splitBaseQtyToDailyUnits(initialCfg, editingEntry.used_qty)
    : { primary: 0, loose: 0 };
  const initialWasted = editingEntry
    ? splitBaseQtyToDailyUnits(initialCfg, editingEntry.wasted_qty)
    : { primary: 0, loose: 0 };

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    setError: fieldError,
    clearErrors,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      business_date: editingEntry?.business_date ?? getBusinessDateIST(),
      inventory_item_id: editingEntry ? String(editingEntry.inventory_item_id) : "",
      used_qty: initialUsed.primary,
      used_loose_qty: initialUsed.loose,
      wasted_qty: initialWasted.primary,
      wasted_loose_qty: initialWasted.loose,
      notes: editingEntry?.notes ?? "",
    },
  });
  const id = useWatch({ control, name: "inventory_item_id" });
  const watchedUsedQty = useWatch({ control, name: "used_qty" }) ?? 0;
  const watchedUsedLooseQty = useWatch({ control, name: "used_loose_qty" }) ?? 0;
  const watchedWastedQty = useWatch({ control, name: "wasted_qty" }) ?? 0;
  const watchedWastedLooseQty = useWatch({ control, name: "wasted_loose_qty" }) ?? 0;

  const selected = items.find((x) => x.id === Number(id));
  const unitConfig = getDailyUnitConfig(selected);

  const usedTotalInPrimaryUnit = convertDailyEntryUnits(
    unitConfig,
    watchedUsedQty,
    watchedUsedLooseQty,
  );
  const wastedTotalInPrimaryUnit = convertDailyEntryUnits(
    unitConfig,
    watchedWastedQty,
    watchedWastedLooseQty,
  );
  const combinedTotalReduction = round(
    usedTotalInPrimaryUnit + wastedTotalInPrimaryUnit,
    3,
  );
  const recoverableFromEdited =
    editingEntry && selected && selected.id === editingEntry.inventory_item_id
      ? editingEntry.used_qty + editingEntry.wasted_qty
      : 0;
  const availableBaseQty = selected
    ? round(selected.current_qty + recoverableFromEdited, 3)
    : 0;
  const remainingAfterEntry = selected
    ? round(availableBaseQty - combinedTotalReduction, 3)
    : 0;
  const exceedsAvailable = Boolean(
    selected &&
      Math.round(combinedTotalReduction * 1000) >
        Math.round(availableBaseQty * 1000),
  );
  const availableBreakdown = selected
    ? formatStockSubUnitDetail(availableBaseQty, selected.unit, selected.unit_quantity)
    : null;

  async function post(input: DailyEntryInput) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    try {
      await onSubmit(input);
      setRetry(null);
      if (!editingEntry) {
        reset({
          business_date: getBusinessDateIST(),
          inventory_item_id: "",
          used_qty: 0,
          used_loose_qty: 0,
          wasted_qty: 0,
          wasted_loose_qty: 0,
          notes: "",
        });
      }
    } catch (e) {
      setRetry(
        e instanceof ApiError && e.status >= 400 && e.status < 500
          ? null
          : input,
      );
      setError(e instanceof Error ? e.message : "Could not save the entry.");
    } finally {
      lock.current = false;
    }
  }

  function submit(v: Values) {
    const item = items.find((i) => i.id === Number(v.inventory_item_id));
    if (!item || !item.is_active) {
      fieldError("inventory_item_id", { message: "Choose an active item." });
      return;
    }
    const cfg = getDailyUnitConfig(item);
    const convertedUsed = convertDailyEntryUnits(
      cfg,
      v.used_qty,
      v.used_loose_qty,
    );
    const convertedWasted = convertDailyEntryUnits(
      cfg,
      v.wasted_qty,
      v.wasted_loose_qty,
    );
    const totalOut = round(convertedUsed + convertedWasted, 3);
    if (totalOut <= 0) {
      fieldError("used_qty", {
        message: "Enter a quantity used or wasted.",
      });
      return;
    }
    const maxAllowed =
      editingEntry && editingEntry.inventory_item_id === item.id
        ? round(item.current_qty + editingEntry.used_qty + editingEntry.wasted_qty, 3)
        : item.current_qty;
    if (Math.round(totalOut * 1000) > Math.round(maxAllowed * 1000)) {
      fieldError("used_qty", {
        message: "Used and wasted quantity exceeds on-hand stock.",
      });
      return;
    }
    void post({
      business_date: v.business_date,
      inventory_item_id: item.id,
      used_qty: convertedUsed,
      wasted_qty: convertedWasted,
      notes: v.notes.trim() || null,
      request_key: editingEntry ? undefined : crypto.randomUUID(),
    });
  }

  const usedBreakdown = selected
    ? formatStockSubUnitDetail(usedTotalInPrimaryUnit, selected.unit, selected.unit_quantity)
    : null;
  const wastedBreakdown = selected
    ? formatStockSubUnitDetail(wastedTotalInPrimaryUnit, selected.unit, selected.unit_quantity)
    : null;
  const remainingBreakdown =
    selected && remainingAfterEntry > 0
      ? formatStockSubUnitDetail(remainingAfterEntry, selected.unit, selected.unit_quantity)
      : null;

  const formContent = (
    <form
      className={
        embedded
          ? "space-y-3.5"
          : "flex flex-1 flex-col gap-3.5 p-4 sm:p-5"
      }
      onSubmit={(e) => void handleSubmit(submit)(e)}
    >
        <fieldset className="space-y-3.5 border-0" disabled={pending || !!retry}>
          <FormField
            label="Business date"
            htmlFor="daily-business-date"
            error={errors.business_date?.message}
          >
            <Controller control={control} name="business_date" render={({ field }) => (
              <DatePicker id="daily-business-date" value={field.value} onChange={field.onChange}
                onBlur={field.onBlur} disabled={pending || !!retry} error={Boolean(errors.business_date)} />
            )} />
          </FormField>

          <FormField
            label="Stock item"
            htmlFor="daily-stock-item"
            error={errors.inventory_item_id?.message}
          >
            <Controller
              control={control}
              name="inventory_item_id"
              render={({ field }) => (
                <InventoryItemCombobox
                  id="daily-stock-item"
                  items={items}
                  filterActiveOnly
                  value={field.value}
                  onChange={(nextId) => {
                    field.onChange(nextId);
                    setValue("used_qty", 0);
                    setValue("used_loose_qty", 0);
                    setValue("wasted_qty", 0);
                    setValue("wasted_loose_qty", 0);
                    clearErrors([
                      "used_qty",
                      "used_loose_qty",
                      "wasted_qty",
                      "wasted_loose_qty",
                    ]);
                  }}
                  onBlur={field.onBlur}
                  disabled={pending || !!retry}
                  error={Boolean(errors.inventory_item_id)}
                />
              )}
            />
          </FormField>

          {selected && (
            <div className="rounded-xl border border-primary/15 bg-primary/[0.04] p-3 text-xs leading-relaxed tabular-nums dark:border-primary/30 dark:bg-primary/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Available: {qty(availableBaseQty)} {unitConfig.baseUnitLabel}
                  {availableBreakdown ? ` (${availableBreakdown})` : ""}
                </span>
                <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {unitConfig.hasLooseInput
                    ? unitConfig.mode === "PACK_LOOSE"
                      ? `1 ${unitConfig.primaryLabel} = ${qty(unitConfig.primaryMultiplier)} ${unitConfig.looseLabel}`
                      : `1 ${unitConfig.primaryLabel} = ${unitConfig.looseDivisor} ${unitConfig.looseLabel}`
                    : `Unit: ${unitConfig.primaryLabel}`}
                </span>
              </div>
              {selected.unit === "PACK" && unitConfig.packSize <= 1 && (
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Pack size is 1 unit. Set &quot;Units available in this pack/item&quot; &gt; 1 on this item to deduct loose PCS.
                </p>
              )}
            </div>
          )}

          {(
            [
              {
                title: "Used quantity",
                primaryId: "daily-used-qty",
                looseId: "daily-used-loose-qty",
                looseAriaLabel: "Used loose quantity",
                primaryName: "used_qty" as const,
                looseName: "used_loose_qty" as const,
                primaryErr: errors.used_qty?.message,
                looseErr: errors.used_loose_qty?.message,
                total: usedTotalInPrimaryUnit,
                breakdown: usedBreakdown,
                prefix: "Used total",
              },
              {
                title: "Wasted quantity",
                primaryId: "daily-wasted-qty",
                looseId: "daily-wasted-loose-qty",
                looseAriaLabel: "Wasted loose quantity",
                primaryName: "wasted_qty" as const,
                looseName: "wasted_loose_qty" as const,
                primaryErr: errors.wasted_qty?.message,
                looseErr: errors.wasted_loose_qty?.message,
                total: wastedTotalInPrimaryUnit,
                breakdown: wastedBreakdown,
                prefix: "Wasted total",
              },
            ] as const
          ).map((section) => (
            <FormField
              key={section.primaryName}
              label={section.title}
              htmlFor={section.primaryId}
              error={section.primaryErr ?? section.looseErr}
            >
              {unitConfig.hasLooseInput && unitConfig.looseLabel ? (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 items-start gap-2">
                    <div className="min-w-0">
                      <span className="mb-1 block truncate text-[11px] font-medium leading-4 text-muted-foreground">
                        {unitConfig.mode === "PACK_LOOSE"
                          ? `Packs (x${qty(unitConfig.primaryMultiplier)})`
                          : unitConfig.primaryLabel}
                      </span>
                      <Input
                        id={section.primaryId}
                        type="number"
                        inputMode="decimal"
                        suffixText={unitConfig.primaryLabel}
                        min="0"
                        step="0.001"
                        error={Boolean(section.primaryErr)}
                        {...register(section.primaryName, {
                          setValueAs: toNumberOrZero,
                        })}
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="mb-1 block truncate text-[11px] font-medium leading-4 text-muted-foreground">
                        Loose ({unitConfig.looseLabel})
                      </span>
                      <Input
                        id={section.looseId}
                        aria-label={section.looseAriaLabel}
                        type="number"
                        inputMode="decimal"
                        suffixText={unitConfig.looseLabel}
                        min="0"
                        step={unitConfig.mode === "PACK_LOOSE" ? "0.001" : "1"}
                        error={Boolean(section.looseErr)}
                        {...register(section.looseName, {
                          setValueAs: toNumberOrZero,
                        })}
                      />
                    </div>
                  </div>
                  {section.total > 0 && (
                    <p className="text-[11px] font-medium text-muted-foreground tabular-nums">
                      {section.prefix}: {qty(section.total)} {unitConfig.baseUnitLabel}
                      {section.breakdown ? ` (${section.breakdown})` : ""}
                    </p>
                  )}
                </div>
              ) : (
                <Input
                  id={section.primaryId}
                  type="number"
                  inputMode="decimal"
                  suffixText={selected ? unitConfig.primaryLabel : undefined}
                  min="0"
                  step="0.001"
                  error={Boolean(section.primaryErr)}
                  {...register(section.primaryName, {
                    setValueAs: toNumberOrZero,
                  })}
                />
              )}
            </FormField>
          ))}

          {selected && combinedTotalReduction > 0 && (
            <div
              className={
                exceedsAvailable
                  ? "rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs tabular-nums text-destructive"
                  : "rounded-xl border border-border bg-muted/30 p-3 text-xs tabular-nums text-muted-foreground"
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-foreground">
                <span>
                  Combined stock less: {qty(combinedTotalReduction)}{" "}
                  {unitConfig.baseUnitLabel}
                </span>
                {exceedsAvailable ? (
                  <span className="text-destructive">
                    Exceeds by {qty(round(combinedTotalReduction - availableBaseQty, 3))}{" "}
                    {unitConfig.baseUnitLabel}
                  </span>
                ) : (
                  <span className="text-primary dark:text-[#ebc96f]">
                    Remaining: {qty(remainingAfterEntry)} {unitConfig.baseUnitLabel}
                    {remainingBreakdown ? ` (${remainingBreakdown})` : ""}
                  </span>
                )}
              </div>
            </div>
          )}

          <FormField label="Note (Optional)" htmlFor="daily-note">
            <Input
              id="daily-note"
              maxLength={255}
              placeholder="Add a note"
              {...register("notes")}
            />
          </FormField>
        </fieldset>

        {error && (
          <p className="text-sm font-medium text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className={embedded ? "flex gap-2" : "mt-auto flex gap-2 pt-1"}>
          {onCancel && (
            <Button
              variant="outline"
              type="button"
              size="lg"
              disabled={pending}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          {retry ? (
            <Button
              variant="default"
              type="button"
              size="lg"
              className="w-full"
              loading={pending}
              onClick={() => void post(retry)}
            >
              {pending ? "Saving..." : "Retry entry"}
            </Button>
          ) : (
            <Button
              variant="success"
              type="submit"
              size="lg"
              className="w-full"
              loading={pending}
            >
              {pending
                ? "Saving..."
                : editingEntry
                  ? "Update daily entry"
                  : "Save daily entry"}
            </Button>
          )}
        </div>
      </form>
  );

  if (embedded) return formContent;

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <div className="flex items-start gap-2.5 border-b border-border bg-muted/25 p-4 sm:p-5">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary dark:bg-primary/20 dark:text-[#ebc96f]">
          <ClipboardMinus size={16} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground">
            {editingEntry ? "Edit daily stock entry" : "Daily stock less"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            Record actual kitchen use and spoiled stock separately.
          </p>
        </div>
      </div>
      {formContent}
    </Card>
  );
}
