"use client";
import { useState } from "react";
import { Pencil, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/shared/form-field";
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
import type {
  InventoryItem,
  StockPurchase,
  StockPurchaseLine,
  User,
} from "@/types/domain";
import { usePaginatedPurchases } from "@/hooks/queries";
import { formatActorLabel, formatINR } from "@/lib/format";
import { round } from "@/lib/calculations";
import { DateFilters, inDates, qty, unitCost } from "./shared";

export function PurchasesTab({
  purchases = [],
  items,
  users = [],
  admin = false,
  onEdit,
}: {
  purchases?: (StockPurchase & { lines: StockPurchaseLine[] })[];
  items: InventoryItem[];
  users?: User[];
  admin?: boolean;
  onEdit?: (purchase: StockPurchase & { lines: StockPurchaseLine[] }) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const { page, setPage, pageSize, setPageSize, resetPage } = useServerPaginationState(12);

  const pagedQuery = usePaginatedPurchases({
    page,
    size: pageSize,
    from: from || undefined,
    to: to || undefined,
    search: search.trim() || undefined,
  });

  const localFiltered = purchases
    .filter(
      (p) =>
        inDates(p.business_date, from, to) &&
        `${p.supplier_name ?? ""} ${p.purchase_reference ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase().trim()),
    )
    .sort(
      (a, b) => b.business_date.localeCompare(a.business_date) || b.id - a.id,
    );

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
        <h2>Buying stock</h2>
        <p>Purchase history and line items.</p>
      </div>
      <div className="grid grid-cols-1 items-start gap-3 border-b border-border p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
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
        <FormField
          label="Search"
          htmlFor="purchase-filter-search"
          className="min-w-0"
        >
          <Input
            id="purchase-filter-search"
            leadingIcon={<Search size={16} />}
            clearable
            clearLabel="Clear search"
            onClear={() => {
              setSearch("");
              resetPage();
            }}
            placeholder="Supplier or reference"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
          />
        </FormField>
      </div>

      {rows.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No purchases match these filters.
        </p>
      ) : (
        <div className="space-y-3 p-4 sm:p-5">
          {pagination.paginatedItems.map((p) => {
            const purchaseTotalQty = p.lines.reduce(
              (sum, l) => sum + (Number.isFinite(l.quantity) ? l.quantity : 0),
              0,
            );
            return (
              <details className="rounded-xl border border-border bg-muted/20 p-3.5 sm:p-4" key={p.id}>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    <strong className="block truncate">
                      {p.purchase_reference || `Purchase #${p.id}`}
                    </strong>
                    <small className="text-xs text-muted-foreground">
                      {p.business_date} · {p.supplier_name || "No supplier"} ·{" "}
                      {formatActorLabel(p.created_by_name, p.created_by, users)}
                    </small>
                  </span>
                  <span className="shrink-0 flex items-center gap-2 text-right tabular-nums">
                    <span className="text-xs text-muted-foreground">
                      {p.lines.length} items · Total qty: <strong>{qty(purchaseTotalQty)}</strong>
                    </span>
                    <strong className="text-primary dark:text-[#ebc96f]">
                      {formatINR(p.total_amount)}
                    </strong>
                    {admin && onEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Edit purchase ${p.purchase_reference || p.id}`}
                        leftIcon={<Pencil size={14} aria-hidden="true" />}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onEdit(p);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                  </span>
                </summary>

                {/* Mobile card list for line items */}
                <div className="mt-3 space-y-2 md:hidden">
                  {p.lines.map((l) => {
                    const item = items.find((i) => i.id === l.inventory_item_id);
                    const isPack = l.unit_quantity != null && l.unit_quantity > 1;
                    return (
                      <div
                        key={l.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-xs tabular-nums"
                      >
                        <div className="min-w-0">
                          <strong className="block truncate text-sm">
                            {item?.name ?? `Item #${l.inventory_item_id}`}
                          </strong>
                          <div className="text-muted-foreground mt-0.5">
                            {qty(l.quantity)} {item?.unit ?? ""}
                            {isPack && (
                              <span className="block text-[11px] text-muted-foreground/80">
                                ({qty(round(l.quantity / l.unit_quantity!, 3))} packs × {qty(l.unit_quantity!)} {item?.unit ?? "units"})
                              </span>
                            )}
                            <span className="block">
                              @ {unitCost(l.unit_cost)}/{item?.unit ?? "unit"}
                              {isPack && ` (${formatINR(round(l.unit_cost * l.unit_quantity!, 2))}/pack)`}
                            </span>
                          </div>
                        </div>
                        <strong className="shrink-0 text-sm font-bold text-foreground">
                          {formatINR(l.line_total)}
                        </strong>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table */}
                <div className="mt-3 hidden w-full overflow-x-auto md:block">
                  <Table className="w-full text-left text-sm tabular-nums">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Quantity</TableHead>
                        <TableHead>Calculated unit cost</TableHead>
                        <TableHead>Line total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {p.lines.map((l) => {
                        const item = items.find((i) => i.id === l.inventory_item_id);
                        const isPack = l.unit_quantity != null && l.unit_quantity > 1;
                        return (
                          <TableRow key={l.id}>
                            <TableCell>
                              <strong>{item?.name ?? `Item #${l.inventory_item_id}`}</strong>
                              {item?.sku && <span className="ml-2 text-xs text-muted-foreground">({item.sku})</span>}
                            </TableCell>
                            <TableCell>
                              <span className="font-medium">{qty(l.quantity)} {item?.unit ?? ""}</span>
                              {isPack && (
                                <span className="block text-xs text-muted-foreground">
                                  {qty(round(l.quantity / l.unit_quantity!, 3))} packs × {qty(l.unit_quantity!)} {item?.unit ?? "units"}
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              <span>{unitCost(l.unit_cost)} / {item?.unit ?? "unit"}</span>
                              {isPack && (
                                <span className="block text-xs text-muted-foreground">
                                  ({formatINR(round(l.unit_cost * l.unit_quantity!, 2))}/pack)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="font-semibold">
                              {formatINR(l.line_total)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </details>
            );
          })}
        </div>
      )}

      <TablePagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        totalItems={pagination.totalItems}
        pageSize={pagination.pageSize}
        startIndex={pagination.startIndex}
        endIndex={pagination.endIndex}
        onPageChange={pagination.setCurrentPage}
        onPageSizeChange={pagination.setPageSize}
        isFetching={pagedQuery.isFetching}
        itemLabel="purchases"
      />
    </Card>
  );
}
