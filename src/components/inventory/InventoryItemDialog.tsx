"use client";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { InventoryItem } from "@/types/domain";
import type { InventoryInput } from "@/services/api/types";
import { formatINR } from "@/lib/format";
import {
  calculateTotalBaseQuantity,
  calculatePerPieceCost,
  round,
} from "@/lib/calculations";
import { qty } from "./shared";

const UNIT_LABELS: Record<string, string> = {
  KG: "KG",
  PIECE: "PCS",
  LITRE: "LITER",
  PACK: "PACK",
};

const schema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(150),
    sku: z.string().max(60),
    unit: z.enum(["PACK", "KG", "LITRE", "PIECE"]),
    unit_quantity: z.number().finite().positive("Must be greater than 0").optional(),
    current_qty: z.number().finite().min(0),
    opening_balance_value: z.number().finite().min(0).optional(),
    avg_unit_cost: z.number().finite().min(0).optional(),
    min_limit_qty: z.number().finite().min(0),
    critical_limit_qty: z.number().finite().min(0),
    is_active: z.boolean(),
  })
  .refine((x) => x.critical_limit_qty <= x.min_limit_qty, {
    path: ["critical_limit_qty"],
    message: "Critical limit must not exceed the low limit.",
  });

type Values = z.infer<typeof schema>;

export function InventoryItemDialog({
  item,
  hasMovements,
  onClose,
  onSave,
  pending,
}: {
  item: InventoryItem | null;
  hasMovements: boolean;
  onClose: () => void;
  onSave: (input: InventoryInput) => Promise<void>;
  pending: boolean;
}) {
  const [error, setError] = useState("");
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: item?.name ?? "",
      sku: item?.sku ?? "",
      unit: item?.unit ?? "KG",
      unit_quantity: item?.unit_quantity ?? 1,
      min_limit_qty: item?.min_limit_qty ?? 0,
      critical_limit_qty: item?.critical_limit_qty ?? 0,
      current_qty: item?.current_qty ?? 0,
      avg_unit_cost: item?.avg_unit_cost ?? 0,
      opening_balance_value:
        item?.opening_balance_value ??
        (item != null ? round(item.current_qty * item.avg_unit_cost, 2) : 0),
      is_active: item?.is_active ?? true,
    },
  });

  const unit = useWatch({ control, name: "unit" }) ?? "KG";
  const unitLabel = UNIT_LABELS[unit] ?? unit;
  const watchedUnitQty = useWatch({ control, name: "unit_quantity" });
  const watchedQty = useWatch({ control, name: "current_qty" }) ?? 0;
  const watchedOpeningVal = useWatch({ control, name: "opening_balance_value" }) ?? 0;
  const watchedAvgCost = useWatch({ control, name: "avg_unit_cost" }) ?? 0;

  const isEditing = item != null;
  const effectiveUnitQty =
    watchedUnitQty != null && Number.isFinite(watchedUnitQty) && watchedUnitQty > 0
      ? watchedUnitQty
      : 1;

  // For new items, current_qty is entered in packs and multiplied by unit_quantity on save.
  // For existing items, item.current_qty is already stored in base units.
  const totalBaseQty = isEditing
    ? round(watchedQty, 3)
    : calculateTotalBaseQuantity(watchedQty, effectiveUnitQty);
  const autoCost = isEditing
    ? watchedAvgCost
    : calculatePerPieceCost(watchedOpeningVal, totalBaseQty);

  const handleQtyChange = (val: number) => {
    setValue("current_qty", val, { shouldValidate: true });
    if (isEditing) {
      const c = getValues("avg_unit_cost") ?? 0;
      setValue("opening_balance_value", round(Math.max(0, val) * Math.max(0, c), 2), {
        shouldValidate: true,
      });
      return;
    }
    const rawU = getValues("unit_quantity");
    const u = rawU != null && Number.isFinite(rawU) && rawU > 0 ? rawU : 1;
    const baseQty = calculateTotalBaseQuantity(val, u);
    const tot = getValues("opening_balance_value") ?? 0;
    const cost = calculatePerPieceCost(tot, baseQty);
    setValue("avg_unit_cost", cost, { shouldValidate: true });
  };

  const handleUnitQuantityChange = (uVal: number | undefined) => {
    setValue("unit_quantity", uVal, { shouldValidate: true });
    if (isEditing) return;
    const u = uVal != null && Number.isFinite(uVal) && uVal > 0 ? uVal : 1;
    const q = getValues("current_qty") ?? 0;
    const baseQty = calculateTotalBaseQuantity(q, u);
    const tot = getValues("opening_balance_value") ?? 0;
    const cost = calculatePerPieceCost(tot, baseQty);
    setValue("avg_unit_cost", cost, { shouldValidate: true });
  };

  const handleOpeningValChange = (val: number) => {
    setValue("opening_balance_value", val, { shouldValidate: true });
    const q = getValues("current_qty") ?? 0;
    if (isEditing) {
      const cost = calculatePerPieceCost(val, q);
      setValue("avg_unit_cost", cost, { shouldValidate: true });
      return;
    }
    const rawU = getValues("unit_quantity");
    const u = rawU != null && Number.isFinite(rawU) && rawU > 0 ? rawU : 1;
    const baseQty = calculateTotalBaseQuantity(q, u);
    const cost = calculatePerPieceCost(val, baseQty);
    setValue("avg_unit_cost", cost, { shouldValidate: true });
  };

  const handleAvgCostChange = (val: number) => {
    setValue("avg_unit_cost", val, { shouldValidate: true });
    const q = getValues("current_qty") ?? 0;
    setValue("opening_balance_value", round(Math.max(0, q) * Math.max(0, val), 2), {
      shouldValidate: true,
    });
  };

  async function save(v: Values) {
    try {
      setError("");
      const unitQty = v.unit_quantity && v.unit_quantity > 0 ? v.unit_quantity : 1;
      const enteredQty = round(v.current_qty ?? 0, 3);
      const openingVal = round(v.opening_balance_value ?? 0, 2);
      const totalBase = isEditing
        ? enteredQty
        : calculateTotalBaseQuantity(enteredQty, unitQty);
      const computedCost = calculatePerPieceCost(openingVal, totalBase);
      const finalCost = isEditing
        ? round(v.avg_unit_cost ?? 0, 4)
        : computedCost > 0
          ? computedCost
          : (v.avg_unit_cost ?? 0);

      await onSave({
        ...v,
        current_qty: enteredQty,
        unit_quantity: unitQty,
        opening_balance_value: openingVal > 0 ? openingVal : null,
        avg_unit_cost: finalCost,
        sku: v.sku.trim() || null,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save item.");
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !pending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">
            {item ? "Edit item & limits" : "New stock item"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {item
              ? "Update item details, packaging, and restock thresholds."
              : "Set up the ingredient name, opening balance, packaging, and stock thresholds."}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 w-full flex-1 flex-col overflow-hidden"
          onSubmit={(e) => void handleSubmit(save)(e)}
        >
          <DialogBody className="space-y-4">
            {/* 1. Name * */}
            <FormField
              label="Name"
              htmlFor="inv-item-name"
              required
              error={errors.name?.message}
            >
              <Input
                id="inv-item-name"
                maxLength={150}
                placeholder="e.g. Sambar Rice, Mustard Seeds, Sunflower Oil"
                error={Boolean(errors.name)}
                {...register("name")}
              />
            </FormField>

            {/* 2. SKU (Optional) */}
            <FormField label="SKU (Optional)" htmlFor="inv-item-sku">
              <Input
                id="inv-item-sku"
                {...register("sku")}
                maxLength={60}
                placeholder="e.g. RAW-RIC-001"
              />
            </FormField>

            {/* 3. Balance + Unit together in one combined field */}
            <FormField
              label={item ? "Current stock & Unit" : "Opening balance & Unit"}
              htmlFor="inv-opening-balance"
              hint={
                item
                  ? unit !== item.unit
                    ? `Unit changing from ${UNIT_LABELS[item.unit] ?? item.unit} to ${unitLabel}; verify stock quantity and cost.`
                    : "Adjust current stock quantity or unit; balance changes record an audited correction."
                  : effectiveUnitQty > 1
                    ? `Entering ${qty(watchedQty)} in packs of ${qty(effectiveUnitQty)} ${unitLabel} (${qty(totalBaseQty)} ${unitLabel} base)`
                    : "Enter initial stock quantity and choose unit"
              }
              error={errors.current_qty?.message}
            >
              <div className="flex items-stretch rounded-xl border border-input bg-card shadow-xs focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 overflow-hidden">
                <Input
                  id="inv-opening-balance"
                  aria-label={item ? "Current stock" : "Opening balance"}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.001"
                  placeholder="0"
                  className="flex-1 min-w-0 border-0 bg-transparent rounded-none focus-visible:ring-0 shadow-none px-3 py-2 text-sm"
                  error={Boolean(errors.current_qty)}
                  value={watchedQty || ""}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    handleQtyChange(Number.isNaN(val) ? 0 : val);
                  }}
                />
                <div className="w-px bg-border my-1.5" />
                <label htmlFor="inv-item-unit" className="sr-only">
                  Unit
                </label>
                <NativeSelect
                  id="inv-item-unit"
                  aria-label="Stock Unit"
                  className="w-28 sm:w-32 border-0 bg-muted/30 px-3 text-sm font-medium focus-visible:ring-0 rounded-none shadow-none cursor-pointer"
                  {...register("unit")}
                >
                  <option value="KG">KG</option>
                  <option value="PIECE">PCS</option>
                  <option value="LITRE">LITER</option>
                  <option value="PACK">PACK</option>
                </NativeSelect>
              </div>
            </FormField>

            {/* 4. Units available in this pack/item (Optional) */}
            <FormField
              label="Units available in this pack/item (Optional)"
              htmlFor="inv-unit-quantity"
              hint="Default 1 (e.g. 12 if 1 pack/box contains 12 PCS or 25 for a 25 KG bag)"
              error={errors.unit_quantity?.message}
            >
              <Input
                id="inv-unit-quantity"
                type="number"
                inputMode="decimal"
                min="0.001"
                step="0.001"
                placeholder="1"
                error={Boolean(errors.unit_quantity)}
                value={watchedUnitQty != null ? watchedUnitQty : ""}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === "") {
                    handleUnitQuantityChange(undefined);
                    return;
                  }
                  const val = parseFloat(raw);
                  handleUnitQuantityChange(Number.isNaN(val) ? undefined : val);
                }}
              />
            </FormField>

            {/* 5 & 6. Opening/Current balance value & Per-unit cost */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField
                  label={item ? "Current stock valuation" : "Opening balance value / price"}
                  htmlFor="inv-opening-balance-value"
                  hint={item ? "Total value of stock on hand in ₹" : "Total value/price of opening stock in ₹"}
                  error={errors.opening_balance_value?.message}
                >
                  <Input
                    id="inv-opening-balance-value"
                    type="number"
                    inputMode="decimal"
                    prefixText="₹"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    error={Boolean(errors.opening_balance_value)}
                    value={watchedOpeningVal || ""}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      handleOpeningValChange(Number.isNaN(val) ? 0 : val);
                    }}
                  />
                </FormField>

                {item ? (
                  <FormField
                    label="Per-unit cost"
                    htmlFor="inv-per-unit-cost"
                    hint={`₹/${unitLabel}${effectiveUnitQty > 1 ? ` · ${formatINR(round(watchedAvgCost * effectiveUnitQty, 2))}/pack` : ""}`}
                    error={errors.avg_unit_cost?.message}
                  >
                    <Input
                      id="inv-per-unit-cost"
                      type="number"
                      inputMode="decimal"
                      prefixText="₹"
                      min="0"
                      step="0.0001"
                      placeholder="0.0000"
                      error={Boolean(errors.avg_unit_cost)}
                      value={watchedAvgCost || ""}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        handleAvgCostChange(Number.isNaN(val) ? 0 : val);
                      }}
                    />
                  </FormField>
                ) : (
                  <FormField
                    label="Per-unit cost (Auto-calculated)"
                    htmlFor="inv-per-unit-cost"
                    hint={
                      totalBaseQty > 0 && autoCost > 0
                        ? `₹${watchedOpeningVal} ÷ ${qty(totalBaseQty)} ${unitLabel} = ₹${autoCost.toFixed(4)}/${unitLabel}`
                        : "Auto-calculated per-unit / per-piece cost"
                    }
                  >
                    <div
                      id="inv-per-unit-cost"
                      className="flex min-h-10 items-center justify-between rounded-xl border border-input bg-muted/40 px-3 py-2 text-sm font-semibold text-foreground select-none"
                    >
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground font-normal">₹</span>
                        <span>{autoCost > 0 ? autoCost.toFixed(4) : "0.0000"}</span>
                        <span className="text-xs font-normal text-muted-foreground">/{unitLabel}</span>
                      </div>
                      {effectiveUnitQty > 1 && autoCost > 0 && (
                        <span className="text-xs font-normal text-muted-foreground">
                          ({formatINR(round(autoCost * effectiveUnitQty, 2))}/pack)
                        </span>
                      )}
                    </div>
                  </FormField>
                )}
              </div>

              {watchedQty > 0 && (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-muted-foreground">
                      {!item && effectiveUnitQty > 1 ? (
                        <>
                          Opening balance: <strong>{qty(watchedQty)} packs</strong> × {qty(effectiveUnitQty)} {unitLabel} ={" "}
                          <strong className="text-foreground">{qty(totalBaseQty)} {unitLabel} total</strong>
                        </>
                      ) : (
                        <>
                          {item ? "Current balance:" : "Opening balance:"}{" "}
                          <strong className="text-foreground">{qty(totalBaseQty)} {unitLabel}</strong>
                        </>
                      )}
                    </span>
                    <span className="text-muted-foreground">
                      Per-unit cost: <strong className="text-foreground">{formatINR(autoCost)}/{unitLabel}</strong>
                    </span>
                  </div>
                  {watchedOpeningVal > 0 && (
                    <div className="flex items-center justify-between border-t border-primary/10 pt-1.5 font-medium">
                      <span className="text-muted-foreground">
                        {item ? "Total stock valuation:" : "Total opening valuation:"}
                      </span>
                      <strong className="font-bold text-foreground">
                        {formatINR(watchedOpeningVal)}
                      </strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 7. Low limit qty and Critical limit qty */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField
                label="Low limit qty"
                htmlFor="inv-min-limit"
                hint="Warning alert threshold"
                error={errors.min_limit_qty?.message}
              >
                <Input
                  id="inv-min-limit"
                  type="number"
                  inputMode="decimal"
                  suffixText={unitLabel}
                  min="0"
                  step="0.001"
                  error={Boolean(errors.min_limit_qty)}
                  {...register("min_limit_qty", { valueAsNumber: true })}
                />
              </FormField>
              <FormField
                label="Critical limit qty"
                htmlFor="inv-critical-limit"
                hint="Urgent restock threshold"
                error={errors.critical_limit_qty?.message}
              >
                <Input
                  id="inv-critical-limit"
                  type="number"
                  inputMode="decimal"
                  suffixText={unitLabel}
                  min="0"
                  step="0.001"
                  error={Boolean(errors.critical_limit_qty)}
                  {...register("critical_limit_qty", { valueAsNumber: true })}
                />
              </FormField>
            </div>

            {/* Active item (when editing) */}
            {item && (
              <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-muted/40 p-3 text-sm font-medium text-foreground">
                <Input type="checkbox" {...register("is_active")} />
                <span>Active item</span>
              </label>
            )}

            {error && (
              <p className="text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="default" type="submit" loading={pending}>
              {pending ? "Saving..." : "Save item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
