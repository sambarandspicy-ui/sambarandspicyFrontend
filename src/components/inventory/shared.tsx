import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { useId } from "react";
import type { InventoryItem, InventoryUnit } from "@/types/domain";
import {
  formatStockSubUnitDetail,
  getDailyUnitConfig,
  getStockStatus,
} from "@/lib/calculations";
import { formatDateTimeIST, formatDecimal, formatINR } from "@/lib/format";
import { FormField } from "@/components/shared/form-field";
import { StatusBadge } from "@/components/shared/status-badge";
import { InventoryItemCombobox } from "./InventoryItemCombobox";
export const unitCost = formatINR;
export const qty = formatDecimal;

export function StockQtyDisplay({
  value,
  unit,
  unitQuantity,
  signed = false,
}: {
  value: number;
  unit?: InventoryUnit | string;
  unitQuantity?: number | null;
  signed?: boolean;
}) {
  const unitLabel = unit
    ? getDailyUnitConfig({ unit: unit as InventoryUnit, unit_quantity: unitQuantity ?? 1 })
        .baseUnitLabel
    : "";
  const detail = unit
    ? formatStockSubUnitDetail(value, unit, unitQuantity)
    : null;
  const prefix = signed && value > 0 ? "+" : "";
  return (
    <>
      <span>
        {prefix}
        {qty(value)}
        {unitLabel ? ` ${unitLabel}` : ""}
      </span>
      {detail && (
        <span className="block text-xs font-normal text-muted-foreground whitespace-nowrap">
          ({detail})
        </span>
      )}
    </>
  );
}
export const dateTime = (s: string) => formatDateTimeIST(s);
export function StockBadge({ item }: { item: InventoryItem }) {
  const status = getStockStatus(
    item.current_qty,
    item.min_limit_qty,
    item.critical_limit_qty,
  );
  return (
    <StatusBadge
      tone={
        status === "CRITICAL"
          ? "critical"
          : status === "LOW"
            ? "warning"
            : "success"
      }
    >
      {status === "CRITICAL"
        ? "Critical"
        : status === "LOW"
          ? "Low stock"
          : "Healthy"}
    </StatusBadge>
  );
}
export function ItemSelect({
  items,
  value,
  onChange,
  label = "Ingredient",
  all = false,
}: {
  items: InventoryItem[];
  value: string;
  onChange: (v: string) => void;
  label?: string;
  all?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <span className="block text-sm font-semibold leading-5 text-foreground">
        {label}
      </span>
      <InventoryItemCombobox
        items={items}
        value={value}
        onChange={onChange}
        allowAll={all}
        allLabel="All ingredients"
        placeholder={all ? "All ingredients" : "Select an item"}
        aria-label={label}
      />
    </div>
  );
}
export function DateFilters({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
}) {
  const fromId = useId();
  const toId = useId();
  return (
    <>
      <FormField label="From" htmlFor={fromId} className="min-w-0">
        <Input
          id={fromId}
          type="date"
          value={from}
          onChange={(e) => onFrom(e.target.value)}
        />
      </FormField>
      <FormField label="To" htmlFor={toId} className="min-w-0">
        <Input
          id={toId}
          type="date"
          value={to}
          onChange={(e) => onTo(e.target.value)}
        />
      </FormField>
    </>
  );
}
export const inDates = (date: string, from: string, to: string) =>
  (!from || date >= from) && (!to || date <= to);
