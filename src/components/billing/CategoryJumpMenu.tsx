import { useEffect, useRef, useState } from "react";
import { BookOpen, X } from "lucide-react";
import type { Category } from "@/types/domain";
import { cn } from "@/lib/utils";

export interface CategoryJumpMenuProps {
  categories: Category[];
  categoryCounts: Map<number, number>;
  activeSectionId: number | null;
  onSelect: (categoryId: number) => void;
  className?: string;
}

export function CategoryJumpMenu({
  categories,
  categoryCounts,
  activeSectionId,
  onSelect,
  className,
}: CategoryJumpMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Categories that have at least 1 item matching current filters
  const visibleCategories = categories.filter((c) => {
    const count = categoryCounts.get(c.id) ?? 0;
    return count > 0;
  });

  if (visibleCategories.length <= 1) {
    return null;
  }

  return (
    <div
      className={cn(
        "fixed bottom-[calc(7.85rem+env(safe-area-inset-bottom))] right-4 z-40 lg:absolute lg:bottom-4 lg:right-4 lg:z-30",
        className,
      )}
    >
      {open && (
        <>
          {/* Backdrop for click-outside dismissal */}
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-[#092b16]/30 backdrop-blur-[1px]"
          />

          {/* Categories picker popover */}
          <div
            ref={menuRef}
            role="menu"
            aria-label="Jump to category"
            className="pos-scroll relative z-50 mb-2.5 max-h-[60dvh] w-64 overflow-y-auto rounded-2xl border border-[#b99a46]/40 bg-[#092b16] p-2 text-[#fff7dc] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#b99a46]/25 px-3 py-2">
              <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#ebc96f]">
                Categories
              </span>
              <button
                type="button"
                aria-label="Close categories menu"
                onClick={() => setOpen(false)}
                className="grid size-7 place-items-center rounded-full text-[#e1c983] transition-colors hover:bg-white/10"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-1 space-y-0.5">
              {visibleCategories.map((c) => {
                const count = categoryCounts.get(c.id) ?? 0;
                const isActive = activeSectionId === c.id;

                return (
                  <button
                    key={c.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSelect(c.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-sm font-semibold transition-colors",
                      isActive
                        ? "bg-[#17552f] text-[#ebc96f] ring-1 ring-[#ebc96f]/40"
                        : "text-[#fff7dc] hover:bg-[#17552f]/70",
                    )}
                  >
                    <span className="truncate">{c.name}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums",
                        isActive
                          ? "bg-[#ebc96f] text-[#092b16]"
                          : "bg-[#ebc96f]/20 text-[#ebc96f]",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Floating launcher trigger button */}
      <button
        type="button"
        aria-expanded={open}
        aria-label="Menu categories jump menu"
        onClick={() => setOpen((prev) => !prev)}
        className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[#ebc96f]/55 bg-[#092b16] px-4 py-2 text-sm font-bold text-[#ebc96f] shadow-xl transition-transform hover:scale-[1.03] active:scale-95"
      >
        <BookOpen size={16} aria-hidden="true" />
        <span>Menu</span>
      </button>
    </div>
  );
}
