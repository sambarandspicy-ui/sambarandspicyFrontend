import { BellRing, Check, CircleCheck, Clock, Package, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { InventoryItem, Notification } from "@/types/domain";
import { StatusBadge } from "@/components/shared/status-badge";
import { getDailyUnitConfig } from "@/lib/calculations";
import { cn } from "@/lib/utils";
import { dateTime, qty } from "./shared";

export function RestockAlertsCard({
  alerts,
  items,
  admin,
  onRead,
  onRefresh,
  pending,
  layout = "stack",
}: {
  alerts: Notification[];
  items: InventoryItem[];
  admin: boolean;
  onRead: (id: number) => void;
  onRefresh: () => void;
  pending: boolean;
  layout?: "stack" | "grid";
}) {
  const open = alerts
    .filter(
      (x) =>
        x.status === "OPEN" &&
        items.some((i) => i.id === x.inventory_item_id && i.is_active),
    )
    .sort((a, b) =>
      a.severity === b.severity
        ? b.created_at.localeCompare(a.created_at)
        : a.severity === "CRITICAL"
          ? -1
          : 1,
    );

  const criticalCount = open.filter((a) => a.severity === "CRITICAL").length;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-border bg-muted/25 p-4 sm:p-5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={cn(
              "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg",
              criticalCount > 0
                ? "bg-red-50 text-destructive dark:bg-red-950/60"
                : open.length > 0
                  ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-primary/10 text-primary dark:bg-primary/20 dark:text-[#ebc96f]",
            )}
          >
            <BellRing size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground">Restock alerts</h2>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
              Items at or below their stock limits.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {open.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              title="Refresh alerts"
              aria-label="Refresh alerts"
              onClick={onRefresh}
            >
              <RefreshCw size={14} aria-hidden="true" />
            </Button>
          )}
          <Badge
            variant={
              criticalCount > 0
                ? "destructive"
                : open.length > 0
                  ? "warning"
                  : "secondary"
            }
            className="tabular-nums"
          >
            {open.length}
          </Badge>
        </div>
      </div>

      {open.length === 0 ? (
        <div
          className={cn(
            "flex items-center justify-center gap-3 text-sm text-muted-foreground",
            layout === "grid"
              ? "flex-col px-6 py-5 text-center sm:flex-row sm:justify-between sm:text-left"
              : "flex-col p-6 text-center sm:p-8",
          )}
        >
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CircleCheck size={18} aria-hidden="true" />
            </span>
            <p>All tracked ingredients are above minimum stock limits.</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw size={14} aria-hidden="true" />}
            onClick={onRefresh}
          >
            Refresh alerts
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "p-4",
            layout === "grid"
              ? "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3"
              : "space-y-2.5",
          )}
        >
          {open.map((a) => {
            const matchedItem = items.find((i) => i.id === a.inventory_item_id);
            const unitLabel = matchedItem
              ? getDailyUnitConfig(matchedItem).baseUnitLabel
              : "";
            const isCritical = a.severity === "CRITICAL";

            return (
              <div
                key={a.id}
                className={cn(
                  "flex flex-col gap-2.5 rounded-xl border border-l-4 p-3.5 transition-colors",
                  isCritical
                    ? "border-red-200/90 border-l-destructive bg-red-50/55 dark:border-red-900/60 dark:bg-red-950/25"
                    : "border-amber-200/80 border-l-warning bg-amber-50/45 dark:border-amber-900/50 dark:bg-amber-950/20",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <StatusBadge tone={isCritical ? "critical" : "warning"}>
                    {isCritical ? "Critical" : "Low stock"}
                  </StatusBadge>
                  {admin && !a.read_at ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 bg-card px-2.5 text-xs"
                      loading={pending}
                      onClick={() => onRead(a.id)}
                    >
                      Mark read
                    </Button>
                  ) : a.read_at ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                      <Check size={12} aria-hidden="true" />
                      Read
                    </span>
                  ) : null}
                </div>

                <div className="min-w-0 space-y-0.5">
                  <strong className="block truncate text-sm font-bold text-foreground">
                    {matchedItem?.name ?? `Ingredient #${a.inventory_item_id}`}
                  </strong>
                  <p className="text-xs leading-relaxed text-foreground/85">
                    {a.message}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs text-muted-foreground tabular-nums">
                  <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                    <Package size={12} aria-hidden="true" />
                    Qty: {qty(a.triggered_qty)}
                    {unitLabel ? ` ${unitLabel}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} aria-hidden="true" />
                    {dateTime(a.last_notified_at)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
