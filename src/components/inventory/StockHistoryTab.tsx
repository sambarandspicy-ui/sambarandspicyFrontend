"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/shared/form-field";
import { NativeSelect } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TablePagination,
  usePagination,
  useServerPaginationState,
} from "@/components/ui/table";
import type { InventoryItem, StockMovement, User } from "@/types/domain";
import { usePaginatedStockMovements } from "@/hooks/queries";
import { formatActorLabel, formatINR } from "@/lib/format";
import {
  DateFilters,
  ItemSelect,
  StockQtyDisplay,
  dateTime,
  inDates,
  unitCost,
} from "./shared";

export function StockHistoryTab({
  movements = [],
  items,
  users = [],
  selected,
  onSelected,
}: {
  movements?: StockMovement[];
  items: InventoryItem[];
  users?: User[];
  selected: string;
  onSelected: (v: string) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState("ALL");
  const { page, setPage, pageSize, setPageSize, resetPage } = useServerPaginationState(12);

  const pagedQuery = usePaginatedStockMovements({
    page,
    size: pageSize,
    from: from || undefined,
    to: to || undefined,
    itemId: selected ? Number(selected) : undefined,
    type,
  });

  const localFiltered = movements
    .filter(
      (m) =>
        (!selected || m.inventory_item_id === Number(selected)) &&
        (type === "ALL" || m.movement_type === type) &&
        inDates(m.business_date, from, to),
    )
    .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.id - a.id);

  const rows = pagedQuery.data?.items ?? localFiltered;
  const pagination = usePagination(rows, pageSize, pagedQuery.data ? {
    page,
    pageSize,
    totalItems: pagedQuery.data.totalItems,
    totalPages: pagedQuery.data.totalPages,
    onPageChange: setPage,
    onPageSizeChange: setPageSize,
  } : undefined);

  return (
    <Card className="overflow-hidden" onWheel={pagination.containerProps.onWheel}>
      <div className="border-b border-border p-4 sm:p-5 [&_h2]:text-base [&_h2]:font-bold [&_p]:mt-1 [&_p]:text-sm [&_p]:text-muted-foreground">
        <h2>Stock history</h2>
        <p>Immutable stock movements and cost snapshots.</p>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
        <DateFilters
          from={from}
          to={to}
          onFrom={(v) => {
            setFrom(v);
            resetPage();
          }}
          onTo={(v) => {
            setTo(v);
            resetPage();
          }}
        />
        <ItemSelect
          items={items}
          value={selected}
          onChange={(v) => {
            onSelected(v);
            resetPage();
          }}
          all
        />
        <FormField
          label="Movement type"
          htmlFor="history-movement-type"
          className="min-w-0"
        >
          <NativeSelect
            id="history-movement-type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              resetPage();
            }}
          >
            {[
              "ALL",
              "PURCHASE",
              "DAILY_USE",
              "WASTE",
              "OPENING",
              "ADJUSTMENT_IN",
              "ADJUSTMENT_OUT",
            ].map((t) => (
              <option value={t} key={t}>
                {t === "ALL" ? "All movements" : t.replaceAll("_", " ")}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>

      {/* Mobile card list */}
      <div className="space-y-3 p-4 md:hidden">
        {pagination.paginatedItems.map((m) => {
          const itemObj = items.find((i) => i.id === m.inventory_item_id);
          return (
            <div
              key={m.id}
              className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block truncate">
                    {itemObj?.name ?? `Item #${m.inventory_item_id}`}
                  </strong>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {m.business_date} · {dateTime(m.recorded_at)} ·{" "}
                    {formatActorLabel(m.recorded_by_name, m.recorded_by, users)}
                  </span>
                </div>
                <Badge variant="secondary" className="shrink-0 text-[10px]">
                  {m.movement_type.replaceAll("_", " ")}
                </Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-card p-2.5 text-xs tabular-nums">
                <div>
                  <span className="block text-muted-foreground">Delta</span>
                  <strong
                    className={
                      m.quantity_delta >= 0 ? "text-success" : "text-destructive"
                    }
                  >
                    <StockQtyDisplay
                      value={m.quantity_delta}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                      signed
                    />
                  </strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Balance</span>
                  <strong>
                    <StockQtyDisplay
                      value={m.balance_after}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Value</span>
                  <strong>{formatINR(m.cost_amount)}</strong>
                </div>
              </div>
              {m.notes && (
                <p className="text-xs text-muted-foreground">Note: {m.notes}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden w-full overflow-x-auto md:block">
        <Table className="w-full text-left text-sm tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead>Business date / time</TableHead>
              <TableHead>Ingredient</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Qty delta</TableHead>
              <TableHead>Unit cost snapshot</TableHead>
              <TableHead>Cost value</TableHead>
              <TableHead>Balance after</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagination.paginatedItems.map((m) => {
              const itemObj = items.find((i) => i.id === m.inventory_item_id);
              return (
                <TableRow key={m.id}>
                  <TableCell>
                    {m.business_date}
                    <small className="block text-xs text-muted-foreground">
                      Posted {dateTime(m.recorded_at)}
                    </small>
                  </TableCell>
                  <TableCell>
                    {itemObj?.name ?? `Item #${m.inventory_item_id}`}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {m.movement_type.replaceAll("_", " ")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <span
                      className={
                        m.quantity_delta >= 0
                          ? "font-medium text-success"
                          : "font-medium text-destructive"
                      }
                    >
                      <StockQtyDisplay
                        value={m.quantity_delta}
                        unit={itemObj?.unit}
                        unitQuantity={itemObj?.unit_quantity}
                        signed
                      />
                    </span>
                  </TableCell>
                  <TableCell>{unitCost(m.cost_per_unit_snapshot)}</TableCell>
                  <TableCell>{formatINR(m.cost_amount)}</TableCell>
                  <TableCell>
                    <StockQtyDisplay
                      value={m.balance_after}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </TableCell>
                  <TableCell>{formatActorLabel(m.recorded_by_name, m.recorded_by, users)}</TableCell>
                  <TableCell>{m.notes || "-"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {rows.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No movements match these filters.
        </p>
      ) : (
        <TablePagination
          currentPage={pagination.currentPage}
          pageSize={pagination.pageSize}
          totalItems={pagination.totalItems}
          totalPages={pagination.totalPages}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          onPageChange={pagination.setCurrentPage}
          onPageSizeChange={pagination.setPageSize}
          isFetching={pagedQuery.isFetching}
          itemLabel="movements"
        />
      )}
    </Card>
  );
}
