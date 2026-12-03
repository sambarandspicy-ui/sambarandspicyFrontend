"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function useIsSmallScreen(maxWidth = 767): boolean {
  const [isSmall, setIsSmall] = React.useState<boolean>(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(`(max-width: ${maxWidth}px)`).matches;
  });

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia(`(max-width: ${maxWidth}px)`);
    const update = () => setIsSmall(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, [maxWidth]);

  return isSmall;
}

function getNormalPageNumbers(
  currentPage: number,
  totalPages: number,
): (number | "ellipsis-start" | "ellipsis-end")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const items: (number | "ellipsis-start" | "ellipsis-end")[] = [1];
  let start = Math.max(2, currentPage - 1);
  let end = Math.min(totalPages - 1, currentPage + 1);

  if (currentPage <= 3) {
    start = 2;
    end = 4;
  } else if (currentPage >= totalPages - 2) {
    start = totalPages - 3;
    end = totalPages - 1;
  }

  if (start > 2) {
    items.push("ellipsis-start");
  }
  for (let p = start; p <= end; p++) {
    items.push(p);
  }
  if (end < totalPages - 1) {
    items.push("ellipsis-end");
  }
  items.push(totalPages);
  return items;
}

export interface ServerPaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function useServerPaginationState(defaultPageSize = 12) {
  const [page, setPage] = React.useState<number>(1);
  const [pageSize, setPageSizeState] = React.useState<number>(defaultPageSize);

  const setPageSize = React.useCallback((nextSize: number) => {
    setPageSizeState(nextSize);
    setPage(1);
  }, []);

  const resetPage = React.useCallback(() => {
    setPage(1);
  }, []);

  return {
    page,
    setPage,
    pageSize,
    setPageSize,
    resetPage,
  };
}

export interface PaginationState<T> {
  currentPage: number;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  pageSize: number;
  setPageSize: (size: number) => void;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  paginatedItems: T[];
  nextPage: () => void;
  prevPage: () => void;
  canNextPage: boolean;
  canPrevPage: boolean;
  containerProps: {
    ref: React.RefObject<HTMLDivElement | null>;
    onWheel: (e: React.WheelEvent) => void;
  };
}

export function usePagination<T>(
  items: T[],
  defaultPageSize: number = 12,
  serverMeta?: ServerPaginationMeta,
): PaginationState<T> {
  const [localPageSize, setLocalPageSizeState] = React.useState<number>(defaultPageSize);
  const [localCurrentPage, setLocalCurrentPage] = React.useState<number>(1);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const lastWheelTime = React.useRef<number>(0);
  const wheelAccumulator = React.useRef<number>(0);
  const isSmallScreen = useIsSmallScreen();

  const isServer = serverMeta != null;
  const pageSize = isServer ? serverMeta.pageSize : localPageSize;
  const currentPage = isServer ? serverMeta.page : localCurrentPage;
  const totalItems = isServer ? serverMeta.totalItems : items.length;
  const totalPages = isServer
    ? Math.max(1, serverMeta.totalPages)
    : Math.max(1, Math.ceil(totalItems / pageSize));

  // Reset page when items array changes or currentPage is out of bounds
  React.useEffect(() => {
    if (!isServer && currentPage > totalPages) {
      setLocalCurrentPage(1);
    } else if (isServer && totalItems > 0 && currentPage > totalPages) {
      serverMeta.onPageChange(totalPages);
    }
  }, [isServer, currentPage, totalPages, totalItems, serverMeta]);

  const setCurrentPage: React.Dispatch<React.SetStateAction<number>> = React.useCallback(
    (action) => {
      if (isServer) {
        const nextVal = typeof action === "function" ? action(currentPage) : action;
        serverMeta.onPageChange(Math.min(Math.max(1, nextVal), totalPages));
      } else {
        setLocalCurrentPage(action);
      }
    },
    [isServer, currentPage, totalPages, serverMeta],
  );

  const setPageSize = React.useCallback(
    (size: number) => {
      if (isServer) {
        serverMeta.onPageSizeChange(size);
      } else {
        setLocalPageSizeState(size);
        setLocalCurrentPage(1);
      }
    },
    [isServer, serverMeta],
  );

  const startIndex = totalItems === 0 ? 0 : (currentPage - 1) * pageSize;
  const endIndex = isServer
    ? Math.min(startIndex + items.length, totalItems)
    : Math.min(startIndex + pageSize, totalItems);

  const paginatedItems = React.useMemo(() => {
    return isServer ? items : items.slice(startIndex, endIndex);
  }, [isServer, items, startIndex, endIndex]);

  const nextPage = React.useCallback(() => {
    setCurrentPage((prev) => Math.min(prev + 1, totalPages));
  }, [setCurrentPage, totalPages]);

  const prevPage = React.useCallback(() => {
    setCurrentPage((prev) => Math.max(prev - 1, 1));
  }, [setCurrentPage]);

  const canNextPage = currentPage < totalPages;
  const canPrevPage = currentPage > 1;

  // Enable scrollable wheel pagination only on mobile / small screens
  const handleWheel = React.useCallback(
    (e: React.WheelEvent) => {
      if (!isSmallScreen) return;
      if (totalPages <= 1) return;
      if (e.ctrlKey || e.shiftKey) return;

      // Don't intercept scrolling inside dropdowns or text inputs
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("select, input, textarea, [role='listbox'], [data-prevent-page-scroll]")
      ) {
        return;
      }

      const now = Date.now();
      // Cooldown between mouse wheel page changes
      if (now - lastWheelTime.current < 400) return;

      // If container has a vertical scrollbar and is not at edge, allow normal container scroll first
      const el = containerRef.current;
      if (el && el.scrollHeight > el.clientHeight + 10) {
        const isAtBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 10;
        const isAtTop = el.scrollTop <= 10;
        if (e.deltaY > 0 && !isAtBottom) return;
        if (e.deltaY < 0 && !isAtTop) return;
      }

      wheelAccumulator.current += e.deltaY;

      if (wheelAccumulator.current > 40) {
        if (currentPage < totalPages) {
          lastWheelTime.current = now;
          wheelAccumulator.current = 0;
          nextPage();
        }
      } else if (wheelAccumulator.current < -40) {
        if (currentPage > 1) {
          lastWheelTime.current = now;
          wheelAccumulator.current = 0;
          prevPage();
        }
      }
    },
    [isSmallScreen, currentPage, totalPages, nextPage, prevPage],
  );

  return {
    currentPage,
    setCurrentPage,
    pageSize,
    setPageSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    paginatedItems,
    nextPage,
    prevPage,
    canNextPage,
    canPrevPage,
    containerProps: {
      ref: containerRef,
      onWheel: handleWheel,
    },
  };
}

export interface TablePaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  startIndex?: number;
  endIndex?: number;
  className?: string;
  enableMouseWheel?: boolean;
  isFetching?: boolean;
}

export function TablePagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [12, 24, 36, 48],
  itemLabel = "items",
  startIndex: propStartIndex,
  endIndex: propEndIndex,
  className,
  enableMouseWheel = true,
  isFetching = false,
}: TablePaginationProps) {
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const activeBtnRef = React.useRef<HTMLButtonElement>(null);
  const lastNavWheelTime = React.useRef<number>(0);
  const pageSizeId = React.useId();
  const isSmallScreen = useIsSmallScreen();

  const startIndex = propStartIndex ?? (currentPage - 1) * pageSize;
  const endIndex = propEndIndex ?? Math.min(startIndex + pageSize, totalItems);
  const safeTotalPages = Math.max(1, totalPages);

  // Automatically scroll the active page button into view on mobile scrollable pagination
  React.useEffect(() => {
    if (isSmallScreen && typeof activeBtnRef.current?.scrollIntoView === "function") {
      activeBtnRef.current.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [currentPage, isSmallScreen]);

  const handleNavWheel = (e: React.WheelEvent) => {
    if (!isSmallScreen || !enableMouseWheel || safeTotalPages <= 1) return;
    if (e.ctrlKey) return;

    const now = Date.now();
    if (now - lastNavWheelTime.current < 350) return;

    if (e.deltaY > 20 || e.deltaX > 20) {
      if (currentPage < safeTotalPages) {
        lastNavWheelTime.current = now;
        onPageChange(currentPage + 1);
      }
    } else if (e.deltaY < -20 || e.deltaX < -20) {
      if (currentPage > 1) {
        lastNavWheelTime.current = now;
        onPageChange(currentPage - 1);
      }
    }
  };

  if (totalItems === 0) {
    return null;
  }

  const renderPageButton = (p: number) => (
    <Button
      key={p}
      ref={isSmallScreen && p === currentPage ? activeBtnRef : undefined}
      variant={p === currentPage ? "default" : "outline"}
      size="sm"
      className={cn(
        "size-8 min-w-8 p-0 text-xs shrink-0 font-medium",
        p === currentPage
          ? "bg-primary text-primary-foreground pointer-events-none"
          : "hover:bg-muted",
      )}
      onClick={() => onPageChange(p)}
      aria-label={`Page ${p}`}
      aria-current={p === currentPage ? "page" : undefined}
    >
      {p}
    </Button>
  );

  const normalPages = isSmallScreen
    ? []
    : getNormalPageNumbers(currentPage, safeTotalPages);

  return (
    <nav
      aria-label="Table pagination"
      onWheel={handleNavWheel}
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border bg-card/50 px-4 py-3 text-xs text-muted-foreground",
        className,
      )}
    >
      {/* Left: Summary + Page size dropdown + Optional fetching indicator */}
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Showing{" "}
          <strong className="font-semibold text-foreground">
            {startIndex + 1}–{endIndex}
          </strong>{" "}
          of{" "}
          <strong className="font-semibold text-foreground">
            {totalItems}
          </strong>{" "}
          {itemLabel}
        </span>

        {onPageSizeChange && (
          <div className="flex items-center gap-1.5 ml-1">
            <label
              htmlFor={pageSizeId}
              className="text-muted-foreground whitespace-nowrap"
            >
              Per page:
            </label>
            <select
              id={pageSizeId}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-7 rounded-lg border border-input bg-background px-2 text-xs font-medium text-foreground cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        )}

        {isFetching && (
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Loader2 size={12} className="animate-spin text-primary" />
            Loading…
          </span>
        )}
      </div>

      {/* Right: Scrollable pagination on small/mobile screens, Normal pagination on desktop */}
      <div className="flex items-center gap-1 self-end sm:self-auto">
        <Button
          variant="outline"
          size="sm"
          disabled={currentPage <= 1 || isFetching}
          onClick={() => onPageChange(1)}
          aria-label="First page"
          className="h-8 px-2 text-xs font-semibold"
        >
          «
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={currentPage <= 1 || isFetching}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="Previous page"
          className="h-8 px-2 text-xs font-semibold"
        >
          ‹
        </Button>

        {isSmallScreen ? (
          <div
            ref={scrollContainerRef}
            data-testid="scrollable-pagination-list"
            className="flex items-center gap-1 overflow-x-auto max-w-[160px] xs:max-w-[210px] px-1 py-1 scroll-smooth"
            style={{ scrollbarWidth: "thin" }}
          >
            {Array.from({ length: safeTotalPages }, (_, i) => i + 1).map(renderPageButton)}
          </div>
        ) : (
          <div className="flex items-center gap-1 px-1">
            {normalPages.map((entry) =>
              typeof entry === "number" ? (
                renderPageButton(entry)
              ) : (
                <span
                  key={entry}
                  aria-hidden="true"
                  className="px-1 text-xs font-medium text-muted-foreground select-none"
                >
                  …
                </span>
              ),
            )}
          </div>
        )}

        <Button
          variant="outline"
          size="sm"
          disabled={currentPage >= safeTotalPages || isFetching}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="Next page"
          className="h-8 px-2 text-xs font-semibold"
        >
          ›
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={currentPage >= safeTotalPages || isFetching}
          onClick={() => onPageChange(safeTotalPages)}
          aria-label="Last page"
          className="h-8 px-2 text-xs font-semibold"
        >
          »
        </Button>
      </div>
    </nav>
  );
}
