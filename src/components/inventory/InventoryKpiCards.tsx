import {
  Boxes,
  CircleAlert,
  CircleCheck,
  IndianRupee,
  TriangleAlert,
} from "lucide-react";
import type { InventoryItem } from "@/types/domain";
import { calculateTotalStockValue, getStockStatus } from "@/lib/calculations";
import { formatINR } from "@/lib/format";
import { StatCard } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";

export function InventoryKpiCards({ items }: { items: InventoryItem[] }) {
  const active = items.filter((i) => i.is_active);
  const totalStockValue = calculateTotalStockValue(active, true);
  const statusCounts = (["HEALTHY", "LOW", "CRITICAL"] as const).map(
    (s) =>
      active.filter(
        (i) =>
          getStockStatus(
            i.current_qty,
            i.min_limit_qty,
            i.critical_limit_qty,
          ) === s,
      ).length,
  );
  const cards = [
    {
      title: "Total stock value",
      value: formatINR(totalStockValue),
      subtext: `Across ${active.length} active ${active.length === 1 ? "item" : "items"}`,
      icon: IndianRupee,
      tone: "brand" as const,
      surfaceClass:
        "border-primary/20 bg-gradient-to-br from-card via-card to-primary/[0.04] dark:to-primary/15",
    },
    {
      title: "Tracked ingredients",
      value: active.length,
      subtext: "Active inventory catalog",
      icon: Boxes,
      tone: "brand" as const,
      surfaceClass: "border-border/90 bg-card",
    },
    {
      title: "Healthy items",
      value: statusCounts[0],
      subtext: "Above reorder limit",
      icon: CircleCheck,
      tone: "success" as const,
      surfaceClass:
        "border-emerald-200/80 bg-emerald-50/35 dark:border-emerald-900/50 dark:bg-emerald-950/20",
    },
    {
      title: "Low-stock warnings",
      value: statusCounts[1],
      subtext:
        statusCounts[1] > 0 ? "At or below reorder point" : "No low-stock items",
      icon: TriangleAlert,
      tone: "warning" as const,
      surfaceClass:
        statusCounts[1] > 0
          ? "border-amber-300/80 bg-amber-50/55 dark:border-amber-800/70 dark:bg-amber-950/30"
          : "border-amber-200/60 bg-amber-50/25 dark:border-amber-900/40 dark:bg-amber-950/15",
    },
    {
      title: "Critical stock alerts",
      value: statusCounts[2],
      subtext:
        statusCounts[2] > 0 ? "Immediate restock needed" : "No critical shortages",
      icon: CircleAlert,
      tone: "critical" as const,
      surfaceClass:
        statusCounts[2] > 0
          ? "border-l-4 border-l-destructive border-red-300/90 bg-red-50/65 dark:border-red-800/80 dark:bg-red-950/35"
          : "border-l-4 border-l-destructive/60 border-red-200/70 bg-red-50/30 dark:border-red-900/50 dark:bg-red-950/20",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-5">
      {cards.map((c) => (
        <StatCard
          key={c.title}
          label={c.title}
          value={c.value}
          subtext={c.subtext}
          tone={c.tone}
          className={cn(
            "h-full items-start transition-shadow hover:shadow-[0_6px_24px_rgba(16,59,32,0.09)]",
            c.surfaceClass,
          )}
          icon={<c.icon size={19} aria-hidden="true" />}
        />
      ))}
    </div>
  );
}
