"use client";

import * as React from "react";
import { useState, useRef, useEffect, useMemo, useId } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import type { InventoryItem } from "@/types/domain";
import { formatDecimal, formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface InventoryItemComboboxProps {
  id?: string;
  name?: string;
  items: InventoryItem[];
  value: string | number | undefined | null;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  className?: string;
  allowAll?: boolean;
  allLabel?: string;
  showStockDetails?: boolean;
  filterActiveOnly?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
}

function formatStockBalance(val: number | null | undefined): string {
  const safe = val != null && Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 3,
  }).format(safe);
}

export function InventoryItemCombobox({
  id: explicitId,
  name,
  items,
  value,
  onChange,
  onBlur,
  placeholder = "Select an item",
  disabled = false,
  error = false,
  className,
  allowAll = false,
  allLabel = "All ingredients",
  showStockDetails = true,
  filterActiveOnly = false,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
}: InventoryItemComboboxProps) {
  const generatedId = useId();
  const id = explicitId || generatedId;
  const listboxId = `${id}-listbox`;

  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [dropdownPosition, setDropdownPosition] = useState<{
    top: number;
    left: number;
    width: number;
    isAbsolute?: boolean;
  }>({ top: 0, left: 0, width: 0, isAbsolute: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const stringValue = value != null ? String(value) : "";

  // Selected item lookup
  const selectedItem = useMemo(() => {
    if (!stringValue || (allowAll && stringValue === "")) return null;
    return items.find((i) => String(i.id) === stringValue) ?? null;
  }, [items, stringValue, allowAll]);

  // Filtered items list by name, sku, and unit
  const filteredItems = useMemo(() => {
    let list = items;
    if (filterActiveOnly) {
      list = list.filter((i) => i.is_active || String(i.id) === stringValue);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((i) => {
      const nameMatch = i.name.toLowerCase().includes(q);
      const unitMatch = String(i.unit).toLowerCase().includes(q);
      const skuMatch = i.sku ? i.sku.toLowerCase().includes(q) : false;
      return nameMatch || unitMatch || skuMatch;
    });
  }, [items, filterActiveOnly, stringValue, searchQuery]);

  // Total selectable options count (including "All" if allowed and query is empty or matches)
  const showAllOption =
    allowAll &&
    (!searchQuery.trim() ||
      allLabel.toLowerCase().includes(searchQuery.trim().toLowerCase()));
  const totalOptions = (showAllOption ? 1 : 0) + filteredItems.length;

  // Sync native change event listener on trigger button for test runner / form compatibility
  useEffect(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const handler = (e: Event) => {
      const target = e.target as HTMLButtonElement & { value?: string };
      if (target && target.value !== undefined) {
        onChange(target.value);
      }
    };
    btn.addEventListener("change", handler);
    return () => btn.removeEventListener("change", handler);
  }, [onChange]);

  // Update floating popover position relative to dialog or viewport
  const updatePosition = React.useCallback(() => {
    if (!triggerRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const dropdownHeight = 300;
    const spaceBelow = window.innerHeight - triggerRect.bottom;
    const spaceAbove = triggerRect.top;

    const dialogEl = triggerRef.current.closest<HTMLElement>("[role='dialog']");
    let isTransformed = false;
    let containerRect = {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };

    if (dialogEl && typeof window !== "undefined") {
      const style = window.getComputedStyle(dialogEl);
      isTransformed =
        style.transform !== "none" || style.perspective !== "none";
      if (isTransformed) {
        containerRect = dialogEl.getBoundingClientRect();
      }
    }

    let top: number;
    if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
      top = isTransformed
        ? triggerRect.top - containerRect.top - dropdownHeight - 4
        : Math.max(8, triggerRect.top - dropdownHeight - 4);
    } else {
      top = isTransformed
        ? triggerRect.bottom - containerRect.top + 4
        : triggerRect.bottom + 4;
    }

    const left = isTransformed
      ? triggerRect.left - containerRect.left
      : Math.max(8, triggerRect.left);

    const width = Math.max(triggerRect.width, 280);

    setDropdownPosition({
      top,
      left,
      width,
      isAbsolute: isTransformed,
    });
  }, []);

  const prevOpenRef = useRef(false);

  // When open state changes, auto-focus search immediately and position popover
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      prevOpenRef.current = true;
      updatePosition();
      setSearchQuery("");
      // Set highlighted index to selected item if present
      if (stringValue) {
        const idx = items.findIndex((i) => String(i.id) === stringValue);
        setHighlightedIndex(idx >= 0 ? (allowAll ? idx + 1 : idx) : 0);
      } else {
        setHighlightedIndex(0);
      }

      // Auto-focus search input immediately and ensure focus sticks
      const focusSearch = () => {
        if (searchInputRef.current) {
          searchInputRef.current.focus({ preventScroll: true });
        }
      };
      focusSearch();
      const raf =
        typeof requestAnimationFrame !== "undefined"
          ? requestAnimationFrame(focusSearch)
          : null;
      const timer = setTimeout(focusSearch, 20);

      const handleScrollOrResize = () => updatePosition();
      window.addEventListener("scroll", handleScrollOrResize, true);
      window.addEventListener("resize", handleScrollOrResize);

      return () => {
        if (raf !== null && typeof cancelAnimationFrame !== "undefined") {
          cancelAnimationFrame(raf);
        }
        clearTimeout(timer);
        window.removeEventListener("scroll", handleScrollOrResize, true);
        window.removeEventListener("resize", handleScrollOrResize);
      };
    } else if (!open && prevOpenRef.current) {
      prevOpenRef.current = false;
      setSearchQuery("");
      onBlur?.();
    }
  }, [open, updatePosition, stringValue, items, allowAll, onBlur]);

  // Handle outside clicks to close popover
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
        setSearchQuery("");
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open]);

  // Scroll active highlighted item into view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const items = listRef.current.querySelectorAll<HTMLElement>("[role='option']");
    const activeEl = items[highlightedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [open, highlightedIndex]);

  // Select an item by value
  function selectValue(val: string) {
    onChange(val);
    setOpen(false);
    setSearchQuery("");
    triggerRef.current?.focus();
  }

  // Handle keyboard navigation on trigger button
  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpen(true);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setSearchQuery("");
    }
  }

  // Handle keyboard navigation inside search input without blocking regular character typing
  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Stop propagation so parent Sheet / Dialog doesn't capture keystrokes or close on Escape
    e.stopPropagation();

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (totalOptions > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalOptions > 0) {
        setHighlightedIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (totalOptions === 0) return;

      if (showAllOption && highlightedIndex === 0) {
        selectValue("");
      } else {
        const itemIdx = showAllOption ? highlightedIndex - 1 : highlightedIndex;
        const item = filteredItems[itemIdx];
        if (item) {
          selectValue(String(item.id));
        }
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setSearchQuery("");
      triggerRef.current?.focus();
    }
  }

  // Display text in the trigger button
  const triggerLabel = useMemo(() => {
    if (allowAll && stringValue === "") {
      return allLabel;
    }
    if (selectedItem) {
      return `${selectedItem.name} (${selectedItem.unit})`;
    }
    return placeholder;
  }, [allowAll, stringValue, allLabel, selectedItem, placeholder]);

  // Locate closest dialog element to portal inside the dialog FocusScope, or fallback to document.body
  const dialogEl =
    typeof document !== "undefined"
      ? triggerRef.current?.closest<HTMLElement>("[role='dialog']")
      : null;
  const portalTarget =
    typeof document !== "undefined" ? dialogEl || document.body : null;

  return (
    <div className={cn("relative w-full", className)}>
      <button
        ref={triggerRef}
        id={id}
        name={name}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={error || undefined}
        role="combobox"
        value={stringValue}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "flex h-11 w-full items-center justify-between rounded-xl border border-input bg-background px-3 text-left text-base text-foreground transition-shadow outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:text-sm",
          error && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/25",
          !selectedItem && !allowAll && "text-muted-foreground",
        )}
      >
        <span className="truncate min-w-0 pr-2">
          {triggerLabel}
          {selectedItem && showStockDetails && (
            <span className="ml-1.5 text-xs text-muted-foreground hidden sm:inline">
              · On hand: {formatStockBalance(selectedItem.current_qty)}
            </span>
          )}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground opacity-60" aria-hidden="true" />
      </button>

      {/* Popover dropdown floating over content */}
      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={dropdownRef}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onFocusCapture={(e) => e.stopPropagation()}
            onKeyDownCapture={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                setSearchQuery("");
                triggerRef.current?.focus();
              }
            }}
            className={cn(
              "z-[9999] flex max-h-80 flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl animate-in fade-in-0 zoom-in-95",
              dropdownPosition.isAbsolute ? "absolute" : "fixed",
            )}
            style={{
              top: `${dropdownPosition.top}px`,
              left: `${dropdownPosition.left}px`,
              width: `${dropdownPosition.width}px`,
              maxWidth: "calc(100vw - 1rem)",
            }}
          >
            {/* Search Input Bar with Auto-focus */}
            <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
              <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref={searchInputRef}
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                onFocusCapture={(e) => e.stopPropagation()}
                onFocus={(e) => e.stopPropagation()}
                placeholder="Search items, unit, SKU..."
                aria-autocomplete="list"
                aria-controls={listboxId}
                className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Scrollable Listbox Container */}
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              aria-label="Inventory items"
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="pos-scroll max-h-60 overflow-y-auto overscroll-contain p-1.5 space-y-0.5 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border hover:[&::-webkit-scrollbar-thumb]:bg-muted-foreground/40"
            >
              {/* Optional "All" Option */}
              {showAllOption && (
                <button
                  type="button"
                  role="option"
                  aria-selected={stringValue === ""}
                  onClick={() => selectValue("")}
                  onMouseEnter={() => setHighlightedIndex(0)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors outline-none",
                    highlightedIndex === 0 ? "bg-accent text-accent-foreground font-medium" : "hover:bg-muted/60",
                    stringValue === "" && "font-semibold text-primary dark:text-[#ebc96f]",
                  )}
                >
                  <span className="truncate">{allLabel}</span>
                  {stringValue === "" && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                </button>
              )}

              {/* Items List */}
              {filteredItems.map((item, index) => {
                const effectiveIndex = showAllOption ? index + 1 : index;
                const isSelected = stringValue === String(item.id);
                const isHighlighted = highlightedIndex === effectiveIndex;

                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => selectValue(String(item.id))}
                    onMouseEnter={() => setHighlightedIndex(effectiveIndex)}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors outline-none",
                      isHighlighted ? "bg-accent text-accent-foreground font-medium ring-1 ring-ring/30" : "hover:bg-muted/60",
                      isSelected && "font-semibold text-primary dark:text-[#ebc96f]",
                    )}
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="truncate font-medium">{item.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground font-normal">
                          {" — "}{formatStockBalance(item.current_qty)} {item.unit}
                        </span>
                        {item.sku && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground shrink-0">
                            {item.sku}
                          </span>
                        )}
                      </div>
                      {showStockDetails && (
                        <div className="mt-0.5 text-xs text-muted-foreground font-normal">
                          On hand: <span className="font-medium text-foreground">{formatStockBalance(item.current_qty)} {item.unit}</span>
                          {" · "}
                          Avg: <span className="font-medium text-foreground">{formatINR(item.avg_unit_cost)}</span>
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="size-4 shrink-0 text-primary mt-1" aria-hidden="true" />}
                  </button>
                );
              })}

              {/* Empty State */}
              {totalOptions === 0 && (
                <div className="py-6 px-3 text-center text-sm text-muted-foreground">
                  <p className="font-medium">No matching items found.</p>
                  <p className="mt-1 text-xs opacity-70">
                    No items match your search{searchQuery ? ` for "${searchQuery}"` : ""}.
                  </p>
                </div>
              )}
            </div>
          </div>,
          portalTarget,
        )}
    </div>
  );
}
