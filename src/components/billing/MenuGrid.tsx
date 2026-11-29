import { useMemo, useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { ChoiceMenu } from "@/components/ui/choice-menu";
import { QueryError } from "@/components/shared/QueryState";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Category, MenuItem, PortionSize } from "@/types/domain";
import { DishCard } from "./DishCard";

export type SortMode = "default" | "low" | "high" | "name";

export function MenuGrid({
  items,
  categories,
  title,
  sort,
  onSort,
  loading,
  error,
  quantities,
  canEdit,
  onAdd,
  onRetry,
  onReset,
}: {
  categories: Category[];
  onRetry: () => void;
  onReset: () => void;
  items: MenuItem[];
  title: string;
  sort: SortMode;
  onSort: (value: SortMode) => void;
  loading: boolean;
  error: boolean;
  quantities: Record<number, Record<PortionSize, number>>;
  canEdit: boolean;
  onAdd: (item: MenuItem, portion: PortionSize) => void;
}) {
  const [compact, setCompact] = useState(false);

  const groupedSections = useMemo(() => {
    // When sorting across the whole catalog (e.g. low-to-high price), keep a single flat grid
    if (sort !== "default") return null;

    const byCategory = new Map<number, MenuItem[]>();
    for (const item of items) {
      const list = byCategory.get(item.category_id);
      if (list) list.push(item);
      else byCategory.set(item.category_id, [item]);
    }

    const ordered: { id: number; name: string; items: MenuItem[] }[] = [];
    for (const cat of categories) {
      const catItems = byCategory.get(cat.id);
      if (catItems && catItems.length > 0) {
        ordered.push({ id: cat.id, name: cat.name, items: catItems });
        byCategory.delete(cat.id);
      }
    }
    for (const [id, leftover] of byCategory.entries()) {
      ordered.push({ id, name: "More Dishes", items: leftover });
    }
    return ordered.length > 0 ? ordered : null;
  }, [categories, items, sort]);

  return (
    <section className="mt-3 sm:mt-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-foreground sm:text-base">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {loading
              ? "Loading menu..."
              : `${items.length} ${items.length === 1 ? "item" : "items"} available`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div
            className="flex rounded-xl border border-border bg-muted p-1"
            role="group"
            aria-label="Menu view"
          >
            <Button
              variant={!compact ? "secondary" : "ghost"}
              size="icon"
              aria-label="Photos grid"
              aria-pressed={!compact}
              className={
                !compact
                  ? "size-9 bg-card text-primary shadow-2xs sm:size-9 dark:text-[#ebc96f]"
                  : "size-9 sm:size-9"
              }
              onClick={() => setCompact(false)}
            >
              <LayoutGrid size={16} aria-hidden="true" />
            </Button>
            <Button
              variant={compact ? "secondary" : "ghost"}
              size="icon"
              aria-label="Compact list"
              aria-pressed={compact}
              className={
                compact
                  ? "size-9 bg-card text-primary shadow-2xs sm:size-9 dark:text-[#ebc96f]"
                  : "size-9 sm:size-9"
              }
              onClick={() => setCompact(true)}
            >
              <List size={16} aria-hidden="true" />
            </Button>
          </div>
          <ChoiceMenu
            label="Sort by"
            value={sort}
            onValueChange={onSort}
            options={[
              { value: "default", label: "Default" },
              { value: "low", label: "Price: Low to High" },
              { value: "high", label: "Price: High to Low" },
              { value: "name", label: "Name A-Z" },
            ]}
          />
        </div>
      </div>

      {error ? (
        <QueryError onRetry={onRetry} />
      ) : loading ? (
        <div
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 xl:grid-cols-4"
          aria-label="Loading menu"
          role="status"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton className="h-44 rounded-2xl" key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center">
          <EmptyState
            title="No dishes found"
            description="Try a different search or category."
          />
          <Button variant="outline" onClick={onReset}>
            Reset filters
          </Button>
        </div>
      ) : groupedSections ? (
        <div className="space-y-6 sm:space-y-8">
          {groupedSections.map((section) => (
            <section
              key={section.id}
              id={`billing-cat-${section.id}`}
              className="scroll-mt-24 space-y-3 sm:scroll-mt-28"
              aria-labelledby={`billing-cat-heading-${section.id}`}
            >
              <div className="flex items-center gap-3">
                <h3
                  id={`billing-cat-heading-${section.id}`}
                  className="font-serif text-lg font-bold tracking-tight text-foreground sm:text-xl dark:text-[#ebc96f]"
                >
                  {section.name}
                </h3>
                <span className="rounded-full border border-[#b58a27]/30 bg-[#f3ecda] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#7c5c17] dark:bg-[#b58a27]/20 dark:text-[#ebc96f]">
                  {section.items.length}
                </span>
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-gradient-to-r from-[#b58a27]/35 to-transparent"
                />
              </div>

              <div
                className={
                  compact
                    ? "grid grid-cols-1 gap-2.5 md:grid-cols-2"
                    : "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 xl:grid-cols-4"
                }
              >
                {section.items.map((item) => (
                  <DishCard
                    key={item.id}
                    category={section.name}
                    compact={compact}
                    item={item}
                    quantities={quantities[item.id] ?? { FULL: 0, HALF: 0 }}
                    canEdit={canEdit}
                    onAdd={(portion) => onAdd(item, portion)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div
          className={
            compact
              ? "grid grid-cols-1 gap-2.5 md:grid-cols-2"
              : "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 xl:grid-cols-4"
          }
        >
          {items.map((item) => (
            <DishCard
              key={item.id}
              category={
                categories.find((c) => c.id === item.category_id)?.name ?? "Menu"
              }
              compact={compact}
              item={item}
              quantities={quantities[item.id] ?? { FULL: 0, HALF: 0 }}
              canEdit={canEdit}
              onAdd={(portion) => onAdd(item, portion)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
