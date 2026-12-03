"use client";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Trash2, ArrowRight, PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import { InventoryItemCombobox } from "./InventoryItemCombobox";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { InventoryItem, StockPurchase, StockPurchaseLine } from "@/types/domain";
import type { PurchaseInput } from "@/services/api/types";
import { formatINR, getBusinessDateIST } from "@/lib/format";
import {
  calculateStockAddition,
  calculateUnitCostFromTotal,
  calculateLineTotalFromUnitCost,
  calculateTotalBaseQuantity,
  calculatePerPieceCost,
  round,
} from "@/lib/calculations";
import { qty } from "./shared";

const schema = z.object({
  business_date: z.string().min(1, "Select a date"),
  supplier_name: z.string().max(150),
  purchase_reference: z.string().max(100),
  notes: z.string().max(255),
  lines: z
    .array(
      z.object({
        inventory_item_id: z.string().min(1, "Select an item"),
        quantity: z
          .number()
          .finite()
          .positive("Quantity must be greater than zero"),
        unit_quantity: z
          .number()
          .finite()
          .positive("Pack size must be greater than zero")
          .optional(),
        unit_cost: z
          .number()
          .finite()
          .min(0, "Cost cannot be negative"),
        line_total: z
          .number()
          .finite()
          .min(0, "Total cannot be negative")
          .optional(),
      }),
    )
    .min(1, "At least one item line is required"),
});

type Values = z.infer<typeof schema>;

export function AddPurchaseDrawer({
  items,
  purchase,
  onClose,
  onSave,
  pending,
}: {
  items: InventoryItem[];
  purchase?: (StockPurchase & { lines: StockPurchaseLine[] }) | null;
  onClose: () => void;
  onSave: (v: PurchaseInput) => Promise<void>;
  pending: boolean;
}) {
  const [error, setError] = useState("");
  const isEditing = purchase != null;
  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: purchase
      ? {
          business_date: purchase.business_date,
          supplier_name: purchase.supplier_name ?? "",
          purchase_reference: purchase.purchase_reference ?? "",
          notes: purchase.notes ?? "",
          lines:
            purchase.lines.length > 0
              ? purchase.lines.map((l) => {
                  const uQty =
                    l.unit_quantity != null && l.unit_quantity > 0
                      ? l.unit_quantity
                      : 1;
                  return {
                    inventory_item_id: String(l.inventory_item_id),
                    quantity: round(l.quantity / uQty, 3),
                    unit_quantity: uQty,
                    unit_cost: round(l.unit_cost, 4),
                    line_total: round(l.line_total, 2),
                  };
                })
              : [
                  {
                    inventory_item_id: "",
                    quantity: 1,
                    unit_quantity: 1,
                    unit_cost: 0,
                    line_total: 0,
                  },
                ],
        }
      : {
          business_date: getBusinessDateIST(),
          supplier_name: "",
          purchase_reference: "",
          notes: "",
          lines: [
            {
              inventory_item_id: "",
              quantity: 1,
              unit_quantity: 1,
              unit_cost: 0,
              line_total: 0,
            },
          ],
        },
  });

  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = useWatch({ control, name: "lines" }) ?? [];

  const lineTotal = (q: number | undefined, c: number | undefined) =>
    Number.isFinite(q) && Number.isFinite(c) && q! > 0 && c! >= 0
      ? round(q! * c!, 2)
      : 0;

  const total =
    lines.reduce((sum, l) => {
      const lineCost =
        l.line_total != null && l.line_total > 0
          ? l.line_total
          : lineTotal(
              calculateTotalBaseQuantity(l.quantity, l.unit_quantity),
              l.unit_cost,
            );
      return sum + Math.round(lineCost * 100);
    }, 0) / 100;

  const totalQuantity = lines.reduce(
    (sum, l) =>
      sum +
      (Number.isFinite(l.quantity) && l.quantity > 0
        ? calculateTotalBaseQuantity(l.quantity, l.unit_quantity)
        : 0),
    0,
  );

  const handleQuantityChange = (index: number, newQty: number) => {
    setValue(`lines.${index}.quantity`, newQty, { shouldValidate: true });
    const unitQty = getValues(`lines.${index}.unit_quantity`) ?? 1;
    const baseQty = calculateTotalBaseQuantity(newQty, unitQty);
    if (baseQty > 0) {
      const currentLineTotal = getValues(`lines.${index}.line_total`);
      const currentUnitCost = getValues(`lines.${index}.unit_cost`);
      if (currentLineTotal != null && currentLineTotal > 0) {
        const autoCost = calculatePerPieceCost(currentLineTotal, baseQty);
        setValue(`lines.${index}.unit_cost`, autoCost, { shouldValidate: true });
      } else if (currentUnitCost != null && currentUnitCost > 0) {
        const autoTotal = calculateLineTotalFromUnitCost(currentUnitCost, baseQty);
        setValue(`lines.${index}.line_total`, autoTotal, { shouldValidate: true });
      }
    }
  };

  const handleUnitQuantityChange = (index: number, newUnitQty: number | undefined) => {
    const u = newUnitQty != null && Number.isFinite(newUnitQty) && newUnitQty > 0 ? newUnitQty : 1;
    setValue(`lines.${index}.unit_quantity`, newUnitQty as any, { shouldValidate: true });
    const currentQty = getValues(`lines.${index}.quantity`) ?? 0;
    const baseQty = calculateTotalBaseQuantity(currentQty, u);
    if (baseQty > 0) {
      const currentLineTotal = getValues(`lines.${index}.line_total`);
      const currentUnitCost = getValues(`lines.${index}.unit_cost`);
      if (currentLineTotal != null && currentLineTotal > 0) {
        const autoCost = calculatePerPieceCost(currentLineTotal, baseQty);
        setValue(`lines.${index}.unit_cost`, autoCost, { shouldValidate: true });
      } else if (currentUnitCost != null && currentUnitCost > 0) {
        const autoTotal = calculateLineTotalFromUnitCost(currentUnitCost, baseQty);
        setValue(`lines.${index}.line_total`, autoTotal, { shouldValidate: true });
      }
    }
  };

  const handleLineTotalChange = (index: number, newTotal: number) => {
    setValue(`lines.${index}.line_total`, newTotal, { shouldValidate: true });
    const currentQty = getValues(`lines.${index}.quantity`) ?? 0;
    const unitQty = getValues(`lines.${index}.unit_quantity`) ?? 1;
    const baseQty = calculateTotalBaseQuantity(currentQty, unitQty);
    if (baseQty > 0) {
      const autoCost = calculatePerPieceCost(newTotal, baseQty);
      setValue(`lines.${index}.unit_cost`, autoCost, { shouldValidate: true });
    }
  };

  const handleUnitCostChange = (index: number, newCost: number) => {
    setValue(`lines.${index}.unit_cost`, newCost, { shouldValidate: true });
    const currentQty = getValues(`lines.${index}.quantity`) ?? 0;
    const unitQty = getValues(`lines.${index}.unit_quantity`) ?? 1;
    const baseQty = calculateTotalBaseQuantity(currentQty, unitQty);
    if (baseQty > 0) {
      const autoTotal = calculateLineTotalFromUnitCost(newCost, baseQty);
      setValue(`lines.${index}.line_total`, autoTotal, { shouldValidate: true });
    }
  };

  async function save(v: Values) {
    try {
      setError("");
      await onSave({
        business_date: v.business_date,
        supplier_name: v.supplier_name.trim() || null,
        purchase_reference: v.purchase_reference.trim() || null,
        notes: v.notes.trim() || null,
        total_amount: total,
        lines: v.lines.map((l) => {
          const enteredQty = round(l.quantity, 3);
          const uQty =
            l.unit_quantity != null && l.unit_quantity > 0
              ? round(l.unit_quantity, 3)
              : 1;
          const baseQty = round(enteredQty * uQty, 3);
          const lineTot =
            l.line_total != null && l.line_total > 0
              ? round(l.line_total, 2)
              : round(baseQty * l.unit_cost, 2);
          const costVal =
            l.line_total != null && l.line_total > 0
              ? round(lineTot / baseQty, 4)
              : round(l.unit_cost, 4);
          return {
            inventory_item_id: Number(l.inventory_item_id),
            quantity: enteredQty,
            unit_quantity: uQty,
            unit_cost: costVal,
            line_total: lineTot,
          };
        }),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save purchase.");
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v && !pending) onClose();
      }}
    >
      <SheetContent
        side="right"
        closeLabel="Close purchase drawer"
        className="w-full sm:max-w-xl"
      >
        <SheetHeader>
          <SheetTitle className="text-lg font-bold">
            {isEditing ? "Edit buying stock" : "Add buying stock"}
          </SheetTitle>
          <SheetDescription className="text-sm text-muted-foreground">
            {isEditing
              ? "Modify purchase details, quantities, or costs and reconcile stock balances."
              : "Record a supplier purchase, auto-calculate unit costs, and update stock balances."}
          </SheetDescription>
        </SheetHeader>

        <form
          className="flex min-h-0 w-full flex-1 flex-col overflow-hidden"
          onSubmit={(e) => void handleSubmit(save)(e)}
        >
          <SheetBody className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField
                label="Business date"
                htmlFor="purchase-date"
                error={errors.business_date?.message}
              >
                <Input
                  id="purchase-date"
                  type="date"
                  error={Boolean(errors.business_date)}
                  {...register("business_date")}
                />
              </FormField>
              <FormField label="Supplier name (Optional)" htmlFor="purchase-supplier">
                <Input
                  id="purchase-supplier"
                  maxLength={150}
                  placeholder="e.g. Metro Cash & Carry"
                  {...register("supplier_name")}
                />
              </FormField>
              <FormField label="Purchase reference (Optional)" htmlFor="purchase-ref">
                <Input
                  id="purchase-ref"
                  maxLength={100}
                  placeholder="e.g. PO-8921 / Invoice #"
                  {...register("purchase_reference")}
                />
              </FormField>
              <FormField label="Notes (Optional)" htmlFor="purchase-notes">
                <Input
                  id="purchase-notes"
                  maxLength={255}
                  placeholder="Remarks or payment terms"
                  {...register("notes")}
                />
              </FormField>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <PackagePlus size={18} className="text-primary" />
                <strong className="text-sm font-bold">Purchase items</strong>
              </div>
              <Button
                variant="outline"
                size="sm"
                type="button"
                leftIcon={<Plus size={15} aria-hidden="true" />}
                onClick={() =>
                  append({
                    inventory_item_id: "",
                    quantity: 1,
                    unit_cost: 0,
                    line_total: 0,
                  })
                }
              >
                Add line
              </Button>
            </div>

            {fields.map((field, i) => {
              const selectedItem = items.find(
                (x) => x.id === Number(lines[i]?.inventory_item_id),
              );
              const lineQty = lines[i]?.quantity ?? 0;
              const lineUnitQty =
                lines[i]?.unit_quantity && lines[i]!.unit_quantity! > 0
                  ? lines[i]!.unit_quantity!
                  : 1;
              const lineCost = lines[i]?.unit_cost ?? 0;
              const currentLineTotal =
                lines[i]?.line_total != null && lines[i]!.line_total! > 0
                  ? lines[i]!.line_total!
                  : lineTotal(
                      calculateTotalBaseQuantity(lineQty, lineUnitQty),
                      lineCost,
                    );

              const priorForItem =
                purchase && selectedItem
                  ? purchase.lines.filter(
                      (l) => l.inventory_item_id === selectedItem.id,
                    )
                  : [];
              const priorQty = priorForItem.reduce((s, l) => s + l.quantity, 0);
              const priorVal = priorForItem.reduce((s, l) => s + l.line_total, 0);
              const baseBeforePurchase = selectedItem
                ? round(selectedItem.current_qty - priorQty, 3)
                : 0;
              const avgBeforePurchase =
                selectedItem && baseBeforePurchase > 0
                  ? round(
                      Math.max(
                        0,
                        selectedItem.current_qty * selectedItem.avg_unit_cost -
                          priorVal,
                      ) / baseBeforePurchase,
                      4,
                    )
                  : 0;

              const stockSummary = selectedItem
                ? calculateStockAddition(
                    Math.max(0, baseBeforePurchase),
                    baseBeforePurchase > 0
                      ? avgBeforePurchase
                      : selectedItem.avg_unit_cost,
                    lineQty,
                    lineCost,
                    lineUnitQty,
                  )
                : null;

              return (
                <div
                  className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5"
                  key={field.id}
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-sm">Item {i + 1}</strong>
                    {fields.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove line ${i + 1}`}
                        onClick={() => remove(i)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </Button>
                    )}
                  </div>

                  <FormField
                    label="Inventory item"
                    htmlFor={`purchase-line-${i}-item`}
                    error={
                      errors.lines?.[i]?.inventory_item_id
                        ? "Select an item."
                        : undefined
                    }
                  >
                    <Controller
                      control={control}
                      name={`lines.${i}.inventory_item_id`}
                      render={({ field }) => (
                        <InventoryItemCombobox
                          id={`purchase-line-${i}-item`}
                          items={items}
                          filterActiveOnly
                          value={field.value}
                          onChange={(newId) => {
                            field.onChange(newId);
                            const itm = items.find((x) => x.id === Number(newId));
                            if (itm) {
                              const itemUnitQty =
                                itm.unit_quantity && itm.unit_quantity > 0
                                  ? itm.unit_quantity
                                  : 1;
                              setValue(`lines.${i}.unit_quantity`, itemUnitQty, {
                                shouldValidate: true,
                              });
                              const currentQty = lines[i]?.quantity ?? 0;
                              const currentCost = lines[i]?.unit_cost ?? 0;
                              if (
                                currentCost === 0 &&
                                itm.avg_unit_cost > 0 &&
                                currentQty > 0
                              ) {
                                handleUnitCostChange(i, itm.avg_unit_cost);
                              } else {
                                handleUnitQuantityChange(i, itemUnitQty);
                              }
                            }
                          }}
                          onBlur={field.onBlur}
                          error={Boolean(errors.lines?.[i]?.inventory_item_id)}
                        />
                      )}
                    />
                  </FormField>

                  <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 md:grid-cols-4 [&_label]:whitespace-nowrap">
                    <FormField
                      label="Quantity"
                      htmlFor={`purchase-line-${i}-qty`}
                      className="min-w-0"
                      hint={
                        lineUnitQty > 1
                          ? `In packs of ${qty(lineUnitQty)} ${selectedItem?.unit ?? "units"}`
                          : undefined
                      }
                      error={errors.lines?.[i]?.quantity?.message}
                    >
                      <Input
                        id={`purchase-line-${i}-qty`}
                        type="number"
                        inputMode="decimal"
                        suffixText={
                          lineUnitQty > 1
                            ? "packs"
                            : (selectedItem?.unit ?? "units")
                        }
                        min="0.001"
                        step="0.001"
                        error={Boolean(errors.lines?.[i]?.quantity)}
                        value={lines[i]?.quantity ?? ""}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          handleQuantityChange(i, Number.isNaN(val) ? 0 : val);
                        }}
                      />
                    </FormField>

                    <FormField
                      label="Pack size"
                      htmlFor={`purchase-line-${i}-pack-size`}
                      className="min-w-0"
                      hint="Optional (default 1)"
                      error={errors.lines?.[i]?.unit_quantity?.message}
                    >
                      <Input
                        id={`purchase-line-${i}-pack-size`}
                        type="number"
                        inputMode="decimal"
                        min="0.001"
                        step="0.001"
                        placeholder="1"
                        error={Boolean(errors.lines?.[i]?.unit_quantity)}
                        value={lines[i]?.unit_quantity != null ? lines[i]?.unit_quantity : ""}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === "") {
                            handleUnitQuantityChange(i, undefined);
                            return;
                          }
                          const val = parseFloat(raw);
                          handleUnitQuantityChange(
                            i,
                            Number.isNaN(val) ? undefined : val,
                          );
                        }}
                      />
                    </FormField>

                    <FormField
                      label="Line total (INR)"
                      htmlFor={`purchase-line-${i}-total`}
                      className="min-w-0"
                      error={errors.lines?.[i]?.line_total?.message}
                    >
                      <Input
                        id={`purchase-line-${i}-total`}
                        type="number"
                        inputMode="decimal"
                        prefixText="₹"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={currentLineTotal || ""}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          handleLineTotalChange(i, Number.isNaN(val) ? 0 : val);
                        }}
                      />
                    </FormField>

                    <FormField
                      label="Unit cost (INR)"
                      htmlFor={`purchase-line-${i}-cost`}
                      className="min-w-0"
                      error={errors.lines?.[i]?.unit_cost?.message}
                    >
                      <Input
                        id={`purchase-line-${i}-cost`}
                        type="number"
                        inputMode="decimal"
                        prefixText="₹"
                        suffixText={
                          selectedItem?.unit ? `/${selectedItem.unit}` : undefined
                        }
                        min="0"
                        step="0.0001"
                        placeholder="0.0000"
                        error={Boolean(errors.lines?.[i]?.unit_cost)}
                        value={lines[i]?.unit_cost ?? ""}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          handleUnitCostChange(i, Number.isNaN(val) ? 0 : val);
                        }}
                      />
                    </FormField>
                  </div>

                  {selectedItem && lineQty > 0 && stockSummary && (
                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-semibold text-foreground/90">
                          Live stock &amp; weighted average preview:
                        </span>
                        {lineUnitQty > 1 && (
                          <span className="text-primary font-medium text-[11px]">
                            {qty(lineQty)} packs × {qty(lineUnitQty)} ={" "}
                            {qty(stockSummary.addedQty)} {selectedItem.unit}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 text-muted-foreground sm:grid-cols-4">
                        <div>
                          <span className="block text-[11px]">Current on-hand</span>
                          <strong className="text-foreground">
                            {qty(selectedItem.current_qty)} {selectedItem.unit}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[11px]">Adding</span>
                          <strong className="text-primary font-bold">
                            +{qty(stockSummary.addedQty)} {selectedItem.unit}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[11px]">Resulting stock</span>
                          <strong className="text-foreground">
                            {qty(stockSummary.resultingQty)} {selectedItem.unit}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[11px]">Updated avg cost</span>
                          <strong className="text-foreground">
                            {formatINR(stockSummary.updatedAvgCost)} / {selectedItem.unit}
                          </strong>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {selectedItem
                        ? `Unit: ${selectedItem.unit}${lineUnitQty > 1 ? ` · Pack size: ${qty(lineUnitQty)} ${selectedItem.unit}` : ""} · Current avg cost: ${formatINR(selectedItem.avg_unit_cost)}`
                        : "Select an item to see stock impact"}
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      Line total: {formatINR(currentLineTotal)}
                    </span>
                  </div>
                </div>
              );
            })}

            {error && (
              <p className="text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            )}
          </SheetBody>

          <SheetFooter className="space-y-2">
            <div className="rounded-xl border border-border bg-card p-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Items: <strong>{fields.length}</strong></span>
                <span>Total items added: <strong>{qty(totalQuantity)} units</strong></span>
              </div>
              <div className="flex items-center justify-between text-base">
                <span className="font-semibold">Purchase total amount</span>
                <strong className="text-lg font-extrabold tabular-nums text-primary dark:text-[#ebc96f]">
                  {formatINR(total)}
                </strong>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Purchases increase stock asset value and automatically recalculate weighted-average
              unit cost; P&amp;L cost is recognized when stock is used or wasted.
            </p>
            <Button
              variant="default"
              type="submit"
              size="lg"
              className="w-full"
              loading={pending}
            >
              {pending ? "Saving..." : isEditing ? "Update purchase" : "Record purchase"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
