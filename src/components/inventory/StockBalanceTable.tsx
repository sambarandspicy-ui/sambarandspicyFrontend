"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { DataTableCard } from "@/components/shared/data-table-card";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  TablePagination,
  usePagination,
  useServerPaginationState,
} from "@/components/ui/table";
import { BookOpen, Pencil, SlidersHorizontal } from "lucide-react";
import type { InventoryItem } from "@/types/domain";
import { usePaginatedInventoryItems } from "@/hooks/queries";
import {
  calculateItemStockValue,
  calculateTotalStockValue,
  formatStockSubUnitDetail,
  getDailyUnitConfig,
  getStockStatus,
  getUnitDisplayLabel,
} from "@/lib/calculations";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StockBadge, StockQtyDisplay, qty, unitCost } from "./shared";

export function StockBalanceTable({
  items,
  admin,
  onLedger,
  onEdit,
  onAdjust,
}: {
  items: InventoryItem[];
  admin: boolean;
  onLedger: (id: number) => void;
  onEdit: (i: InventoryItem) => void;
  onAdjust: (i: InventoryItem) => void;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [archived, setArchived] = useState(false);
  const { page, setPage, pageSize, setPageSize, resetPage } = useServerPaginationState(12);

  const pagedQuery = usePaginatedInventoryItems({
    page,
    size: pageSize,
    search: search.trim() || undefined,
    status,
    archived,
  });

  const localFiltered = items.filter(
    (i) =>
      (archived || i.is_active) &&
      `${i.name} ${i.sku ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase().trim()) &&
      (status === "ALL" ||
        getStockStatus(i.current_qty, i.min_limit_qty, i.critical_limit_qty) ===
        status),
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

  const filterPillClasses = (value: string, active: boolean) => {
    if (!active) return "bg-card text-muted-foreground hover:text-foreground";
    if (value === "HEALTHY") {
      return "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 dark:border-emerald-600 dark:bg-emerald-600";
    }
    if (value === "LOW") {
      return "border-amber-600 bg-amber-600 text-white hover:bg-amber-700";
    }
    if (value === "CRITICAL") {
      return "border-destructive bg-destructive text-white hover:bg-destructive/90";
    }
    return "";
  };

  return (
    <DataTableCard
      title="Current stock balance"
      description="Track quantities, unit valuations, and reorder limits."
      className="flex h-full min-w-0 flex-col"
      actions={
        <Badge variant="secondary" className="tabular-nums">
          {pagination.totalItems} {pagination.totalItems === 1 ? "item" : "items"}
        </Badge>
      }
      onWheel={pagination.containerProps.onWheel}
    >
      <div className="space-y-3 border-b border-border bg-muted/20 px-4 py-3.5 sm:px-5">
        <FilterToolbar
          search={search}
          onSearchChange={(v) => {
            setSearch(v);
            resetPage();
          }}
          placeholder="Search stock"
        >
          <label className="flex min-h-10 cursor-pointer select-none items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            <Input
              type="checkbox"
              checked={archived}
              onChange={(e) => {
                setArchived(e.target.checked);
                resetPage();
              }}
            />
            <span>Show archived</span>
          </label>
        </FilterToolbar>

        <div
          className="pos-scroll no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
          role="group"
          aria-label="Stock status filter"
        >
          {[
            ["ALL", "All"],
            ["HEALTHY", "Healthy"],
            ["LOW", "Low stock"],
            ["CRITICAL", "Critical"],
          ].map(([value, label]) => {
            const isActive = status === value;
            return (
              <Button
                variant={isActive ? "default" : "outline"}
                size="sm"
                className={cn(
                  "shrink-0 rounded-full px-3.5",
                  filterPillClasses(value, isActive),
                )}
                key={value}
                aria-pressed={isActive}
                onClick={() => {
                  setStatus(value);
                  resetPage();
                }}
              >
                {label}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Mobile card list */}
      <div className="space-y-3 p-4 md:hidden">
        {pagination.paginatedItems.map((i) => {
          const cfg = getDailyUnitConfig(i);
          const unitLabel = getUnitDisplayLabel(i.unit);
          return (
            <Card
              key={i.id}
              className={cn(
                "space-y-3 p-4 shadow-xs",
                !i.is_active && "bg-muted/20 opacity-75",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block truncate text-sm font-bold text-foreground">
                    {i.name}
                  </strong>
                  <small className="text-xs text-muted-foreground">
                    {i.sku ?? "No SKU"} · {unitLabel}
                    {cfg.packSize > 1 ? ` · Pack: ${qty(cfg.packSize)} ${cfg.baseUnitLabel}` : ""}
                    {!i.is_active ? " · Archived" : ""}
                  </small>
                </div>
                <StockBadge item={i} />
              </div>
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border/60 bg-muted/45 p-3 text-xs tabular-nums min-[400px]:grid-cols-4">
                <div>
                  <span className="block text-muted-foreground">Balance</span>
                  <strong className="text-sm font-bold text-foreground">
                    <StockQtyDisplay
                      value={i.current_qty}
                      unit={i.unit}
                      unitQuantity={i.unit_quantity}
                    />
                  </strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Low / Crit</span>
                  <strong className="font-semibold">
                    {qty(i.min_limit_qty)} / {qty(i.critical_limit_qty)}
                  </strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Avg cost</span>
                  <strong className="font-semibold">{unitCost(i.avg_unit_cost)}</strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Stock value</span>
                  <strong className="font-semibold text-primary dark:text-[#ebc96f]">
                    {formatINR(calculateItemStockValue(i.current_qty, i.avg_unit_cost))}
                  </strong>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full min-[420px]:w-auto"
                  leftIcon={<BookOpen size={14} aria-hidden="true" />}
                  onClick={() => onLedger(i.id)}
                >
                  View ledger
                </Button>
                {admin && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full min-[420px]:w-auto"
                      leftIcon={<Pencil size={14} aria-hidden="true" />}
                      onClick={() => onEdit(i)}
                    >
                      Edit item &amp; limits
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full min-[420px]:w-auto"
                      leftIcon={<SlidersHorizontal size={14} aria-hidden="true" />}
                      onClick={() => onAdjust(i)}
                    >
                      Stock correction
                    </Button>
                  </>
                )}
              </div>
            </Card>
          );
        })}

        {items.length > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-sm">
            <span className="font-semibold text-foreground">
              Total available stock value (active)
            </span>
            <strong className="shrink-0 font-bold tabular-nums text-primary dark:text-[#ebc96f]">
              {formatINR(calculateTotalStockValue(items))}
            </strong>
          </div>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden max-h-[65vh] w-full overflow-auto md:block">
        <Table className="min-w-0 w-full whitespace-normal text-left text-[13px] tabular-nums [&_td]:px-1.5 [&_td]:py-2.5 [&_th]:px-1.5 [&_td:first-child]:pl-3 [&_th:first-child]:pl-3 [&_td:last-child]:pr-2.5 [&_th:last-child]:pr-2.5">
          <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs">
            <TableRow>
              <TableHead>Ingredient</TableHead>
              <TableHead className="text-right leading-tight">Balance</TableHead>
              <TableHead className="text-right leading-tight">Low / Crit</TableHead>
              <TableHead className="text-right leading-tight">Avg cost</TableHead>
              <TableHead className="text-right leading-tight">Stock value</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagination.paginatedItems.map((i) => {
              const cfg = getDailyUnitConfig(i);
              const unitLabel = getUnitDisplayLabel(i.unit);
              const balanceDetail = formatStockSubUnitDetail(
                i.current_qty,
                i.unit,
                i.unit_quantity,
              );
              return (
                <TableRow
                  key={i.id}
                  className={cn(
                    "transition-colors hover:bg-muted/35",
                    !i.is_active && "bg-muted/15 opacity-75",
                  )}
                >
                  <TableCell className="max-w-[8.5rem]">
                    <strong className="block break-words font-semibold text-foreground">
                      {i.name}
                    </strong>
                    <small className="block break-words text-[11px] leading-snug text-muted-foreground">
                      {i.sku ?? "No SKU"} · {unitLabel}
                      {cfg.packSize > 1 ? ` (${qty(cfg.packSize)} ${cfg.baseUnitLabel})` : ""}
                      {!i.is_active ? " · Archived" : ""}
                    </small>
                  </TableCell>
                  <TableCell className="text-right">
                    <strong className="whitespace-nowrap font-semibold text-foreground">
                      {qty(i.current_qty)} {cfg.baseUnitLabel}
                    </strong>
                    {balanceDetail && (
                      <span className="block text-[11px] leading-tight text-muted-foreground">
                        ({balanceDetail})
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">
                    {qty(i.min_limit_qty)} / {qty(i.critical_limit_qty)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-xs">
                    {unitCost(i.avg_unit_cost)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
                    {formatINR(calculateItemStockValue(i.current_qty, i.avg_unit_cost))}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <StockBadge item={i} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div
                      className="inline-flex items-center justify-end"
                      role="group"
                      aria-label={`Actions for ${i.name}`}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 sm:size-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="View ledger"
                        aria-label={`View ledger for ${i.name}`}
                        onClick={() => onLedger(i.id)}
                      >
                        <BookOpen size={15} aria-hidden="true" />
                      </Button>
                      {admin && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 sm:size-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Edit item & limits"
                            aria-label={`Edit ${i.name} and limits`}
                            onClick={() => onEdit(i)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 sm:size-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Stock correction"
                            aria-label={`Stock correction for ${i.name}`}
                            onClick={() => onAdjust(i)}
                          >
                            <SlidersHorizontal size={15} aria-hidden="true" />
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          {items.length > 0 && (
            <TableFooter className="border-t-2 border-border bg-muted/40">
              <TableRow>
                <TableHead colSpan={4} className="whitespace-normal font-semibold text-foreground">
                  Total available stock value (active)
                </TableHead>
                <TableHead className="whitespace-nowrap text-right font-bold tabular-nums text-primary dark:text-[#ebc96f]">
                  {formatINR(calculateTotalStockValue(items))}
                </TableHead>
                <TableHead colSpan={2}></TableHead>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      {rows.length === 0 && (
        <div className="space-y-3 p-8 text-center text-sm text-muted-foreground">
          <p>No stock items match these filters.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch("");
              setStatus("ALL");
              setArchived(false);
            }}
          >
            Reset filters
          </Button>
        </div>
      )}

      <div className="mt-auto">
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
          itemLabel="stock items"
        />

        <p className="border-t border-border bg-muted/15 px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:px-5">
          Daily stock usage is manual in Phase 1; billing does not auto-deduct raw
          ingredients. All movements are immutable and audited.
        </p>
      </div>
    </DataTableCard>
  );
}
