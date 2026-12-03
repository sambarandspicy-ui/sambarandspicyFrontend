import { round } from "@/lib/calculations";
import type { ReportDateRange, ReportPeriod } from "@/types/domain";

export function formatDecimal(value: number | null | undefined) {
  const safeValue = value != null && Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round(safeValue, 2));
}

export function formatINR(
  amount: number | null | undefined,
  options: { compact?: boolean } = {},
) {
  void options;
  const safeAmount = amount != null && Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round(safeAmount, 2));
}

export function getBusinessDateIST(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

/**
 * Parses backend LocalDateTime strings (serialized in Asia/Kolkata without offset)
 * as +05:30 while preserving explicit UTC/offset timestamps (e.g. trailing Z).
 */
export function parseServerTimestamp(value: string | null | undefined): Date {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return new Date(Number.NaN);
  const normalized =
    /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(trimmed) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)
      ? trimmed
      : `${trimmed}+05:30`;
  return new Date(normalized);
}

/** Descending instant comparator safe across mixed UTC ('Z') and naive IST timestamps. */
export function compareTimestampDesc(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const msA = parseServerTimestamp(a).getTime();
  const msB = parseServerTimestamp(b).getTime();
  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    return msB - msA;
  }
  if (Number.isFinite(msB)) return 1;
  if (Number.isFinite(msA)) return -1;
  return (b ?? "").localeCompare(a ?? "");
}

export function formatDateTimeIST(
  value: string | null | undefined,
  options: { includeZone?: boolean } = {},
): string {
  const parsed = parseServerTimestamp(value);
  if (Number.isNaN(parsed.valueOf())) return "";
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
  return options.includeZone === false ? formatted : `${formatted} IST`;
}

export function resolvePeriodRange(
  period: ReportPeriod,
  anchorDate: string | Date = new Date(),
): ReportDateRange {
  if (period === "LIFETIME") return { from: null, to: null };
  const anchor =
    typeof anchorDate === "string" ? anchorDate : getBusinessDateIST(anchorDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor))
    throw new RangeError("Invalid business date");
  const d = new Date(`${anchor}T00:00:00Z`);
  if (Number.isNaN(d.valueOf()) || d.toISOString().slice(0, 10) !== anchor)
    throw new RangeError("Invalid business date");
  const y = d.getUTCFullYear(),
    m = d.getUTCMonth();
  let start = d,
    end = new Date(d);
  if (period === "WEEKLY") {
    start = new Date(d);
    start.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    end = new Date(start);
    end.setUTCDate(start.getUTCDate() + 6);
  }
  if (period === "MONTHLY") {
    start = new Date(Date.UTC(y, m, 1));
    end = new Date(Date.UTC(y, m + 1, 0));
  }
  if (period === "QUARTERLY") {
    const q = Math.floor(m / 3) * 3;
    start = new Date(Date.UTC(y, q, 1));
    end = new Date(Date.UTC(y, q + 3, 0));
  }
  if (period === "YEARLY") {
    start = new Date(Date.UTC(y, 0, 1));
    end = new Date(Date.UTC(y, 11, 31));
  }
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

export function formatActorLabel(
  name?: string | null,
  userId?: number | null,
  users?: readonly {
    id: number;
    full_name?: string | null;
    username?: string | null;
  }[],
): string {
  const trimmed = name?.trim();
  if (trimmed) return trimmed;
  if (userId && userId > 0 && users?.length) {
    const match = users.find((u) => u.id === userId);
    const resolved = match?.full_name?.trim() || match?.username?.trim();
    if (resolved) return resolved;
  }
  if (userId && userId > 0) return `User #${userId}`;
  return "System";
}

export function resolveAssetUrl(
  path: string | null | undefined,
  fallback: string,
): string {
  if (!path) return fallback;
  if (
    path.startsWith("http://") ||
    path.startsWith("https://") ||
    path.startsWith("data:")
  )
    return path;
  if (path.startsWith("/uploads/")) {
    const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";
    try {
      const origin = new URL(apiBase).origin;
      return `${origin}${path}`;
    } catch {
      return path;
    }
  }
  return path;
}
