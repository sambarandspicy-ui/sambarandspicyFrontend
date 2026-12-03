"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import type { InventoryItem, StockDailyEntry, User } from "@/types/domain";
import { usePaginatedDailyEntries } from "@/hooks/queries";
import { formatActorLabel } from "@/lib/format";
import { DateFilters, ItemSelect, StockQtyDisplay, dateTime, inDates } from "./shared";

export function DailyEntriesTab({
  entries = [],
  items,
  users = [],
  admin = false,
  onEdit,
}: {
  entries?: StockDailyEntry[];
  items: InventoryItem[];
  users?: User[];
  admin?: boolean;
  onEdit?: (entry: StockDailyEntry) => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [item, setItem] = useState("");
  const { page, setPage, pageSize, setPageSize, resetPage } = useServerPaginationState(12);

  const pagedQuery = usePaginatedDailyEntries({
    page,
    size: pageSize,
    from: from || undefined,
    to: to || undefined,
    itemId: item ? Number(item) : undefined,
  });

  const localFiltered = entries
    .filter(
      (x) =>
        inDates(x.business_date, from, to) &&
        (!item || x.inventory_item_id === Number(item)),
    )
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at));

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
        <h2>Daily use &amp; waste</h2>
        <p>Recorded kitchen use and wastage.</p>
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
        <ItemSelect
          items={items}
          label="Ingredient"
          value={item}
          onChange={(v) => {
            setItem(v);
            resetPage();
          }}
          all
        />
      </div>

      {/* Mobile card view */}
      <div className="space-y-3 p-4 md:hidden">
        {pagination.paginatedItems.map((x) => {
          const itemObj = items.find((i) => i.id === x.inventory_item_id);
          return (
            <div
              key={x.id}
              className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5 text-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <strong className="truncate">
                  {itemObj?.name ?? `Item #${x.inventory_item_id}`}
                </strong>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {x.business_date}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-card p-2.5 text-xs tabular-nums">
                <div>
                  <span className="block text-muted-foreground">Used</span>
                  <strong className="text-sm">
                    <StockQtyDisplay
                      value={x.used_qty}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </strong>
                </div>
                <div>
                  <span className="block text-muted-foreground">Wasted</span>
                  <strong className="text-sm text-destructive">
                    <StockQtyDisplay
                      value={x.wasted_qty}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </strong>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <div>
                  <span>{formatActorLabel(x.created_by_name, x.created_by, users)}</span>
                  <span className="ml-2">{dateTime(x.posted_at)}</span>
                </div>
                {admin && onEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit daily entry #${x.id}`}
                    leftIcon={<Pencil size={13} aria-hidden="true" />}
                    onClick={() => onEdit(x)}
                  >
                    Edit
                  </Button>
                )}
              </div>
              {x.notes && <p className="text-xs text-muted-foreground">Note: {x.notes}</p>}
            </div>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className="hidden w-full overflow-x-auto md:block">
        <Table className="w-full text-left text-sm tabular-nums">
          <TableHeader>
            <TableRow>
              <TableHead>Business date</TableHead>
              <TableHead>Ingredient</TableHead>
              <TableHead>Used qty</TableHead>
              <TableHead>Wasted qty</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead>Recorded by</TableHead>
              <TableHead>Posted at</TableHead>
              {admin && onEdit && <TableHead>Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagination.paginatedItems.map((x) => {
              const itemObj = items.find((i) => i.id === x.inventory_item_id);
              return (
                <TableRow key={x.id}>
                  <TableCell>{x.business_date}</TableCell>
                  <TableCell>
                    {itemObj?.name ?? `Item #${x.inventory_item_id}`}
                  </TableCell>
                  <TableCell>
                    <StockQtyDisplay
                      value={x.used_qty}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </TableCell>
                  <TableCell>
                    <StockQtyDisplay
                      value={x.wasted_qty}
                      unit={itemObj?.unit}
                      unitQuantity={itemObj?.unit_quantity}
                    />
                  </TableCell>
                  <TableCell>{x.notes || "-"}</TableCell>
                  <TableCell>{formatActorLabel(x.created_by_name, x.created_by, users)}</TableCell>
                  <TableCell>{dateTime(x.posted_at)}</TableCell>
                  {admin && onEdit && (
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Edit daily entry"
                        aria-label={`Edit daily entry #${x.id}`}
                        onClick={() => onEdit(x)}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {rows.length === 0 && (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No daily entries match these filters.
        </p>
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
        itemLabel="daily entries"
      />
    </Card>
  );
}
