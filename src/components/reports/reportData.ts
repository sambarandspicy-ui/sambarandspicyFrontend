import type {
  FinancialSummaryReport,
  InventorySummaryRow,
  MenuItemSalesRow,
  OperatingExpense,
  ReportDateRange,
  ReportPeriod,
  SalesLedgerRow,
  SalesTrendPoint,
  StoreSettings,
  WasteAnalysisRow,
} from "@/types/domain";
import { round } from "@/lib/calculations";

export type TopSeller = {
  menu_item_id: number;
  item_name: string;
  quantity_sold: number;
  sales_revenue: number;
  sales_share_percent: number | null;
  estimated_contribution: number | null;
};

export type StockWaste = InventorySummaryRow & {
  used_cost: number;
  waste_cost: number;
  waste_ratio_percent: number | null;
};

export type ReportData = {
  period: ReportPeriod;
  range: ReportDateRange;
  store: StoreSettings;
  generatedAt: string;
  summary: FinancialSummaryReport;
  trend: SalesTrendPoint[];
  ledger: SalesLedgerRow[];
  sellers: TopSeller[];
  stock: StockWaste[];
  expenses: OperatingExpense[];
};

const safeNum = (v: number | null | undefined, fallback = 0): number =>
  v != null && Number.isFinite(Number(v)) ? Number(v) : fallback;

const safeNullableNum = (v: number | null | undefined): number | null =>
  v != null && Number.isFinite(Number(v)) ? Number(v) : null;

export function buildReportData(input: {
  period: ReportPeriod;
  range: ReportDateRange;
  store: StoreSettings;
  summary: FinancialSummaryReport & { trend?: SalesTrendPoint[] };
  ledger: SalesLedgerRow[];
  items: MenuItemSalesRow[];
  inventory: InventorySummaryRow[];
  waste: WasteAnalysisRow[];
  expenses: OperatingExpense[];
  generatedAt?: string;
}): ReportData {
  const safeSummary: FinancialSummaryReport = {
    ...input.summary,
    sales_revenue: safeNum(input.summary?.sales_revenue),
    stock_used_cost: safeNum(input.summary?.stock_used_cost),
    waste_cost: safeNum(input.summary?.waste_cost),
    stock_adjustment_loss: safeNum(input.summary?.stock_adjustment_loss),
    operating_expense: safeNum(input.summary?.operating_expense),
    purchase_cash_outflow: safeNum(input.summary?.purchase_cash_outflow),
    contribution_after_stock_cost: safeNum(
      input.summary?.contribution_after_stock_cost,
    ),
    estimated_operating_profit: safeNum(
      input.summary?.estimated_operating_profit,
    ),
    waste_ratio_percent: safeNullableNum(input.summary?.waste_ratio_percent),
    estimated_operating_margin_percent: safeNullableNum(
      input.summary?.estimated_operating_margin_percent,
    ),
  };

  const grouped = new Map<number, TopSeller>();
  for (const r of input.items ?? []) {
    const row = grouped.get(r.menu_item_id) ?? {
      menu_item_id: r.menu_item_id,
      item_name: r.item_name,
      quantity_sold: 0,
      sales_revenue: 0,
      sales_share_percent: null,
      estimated_contribution: 0,
    };
    row.item_name = r.item_name > row.item_name ? r.item_name : row.item_name;
    const qtySold = safeNum(r.quantity_sold);
    const itemRevenue = safeNum(r.sales_revenue);
    row.quantity_sold += qtySold;
    row.sales_revenue = round(row.sales_revenue + itemRevenue);

    const profit = safeNullableNum(r.estimated_item_profit);
    if (profit === null || row.estimated_contribution === null) {
      row.estimated_contribution = null;
    } else {
      row.estimated_contribution = round(row.estimated_contribution + profit);
    }
    grouped.set(r.menu_item_id, row);
  }

  const sellers = [...grouped.values()]
    .sort(
      (a, b) =>
        b.quantity_sold - a.quantity_sold ||
        b.sales_revenue - a.sales_revenue ||
        a.item_name.localeCompare(b.item_name),
    )
    .map((x) => ({
      ...x,
      sales_share_percent:
        safeSummary.sales_revenue > 0 && x.sales_revenue >= 0
          ? round((x.sales_revenue / safeSummary.sales_revenue) * 100)
          : null,
    }));

  const stock = (input.inventory ?? []).map((i) => {
    const w = (input.waste ?? []).find(
      (x) => x.inventory_item_id === i.inventory_item_id,
    );
    return {
      ...i,
      opening_qty: safeNum(i.opening_qty),
      opening_value: safeNum(i.opening_value),
      purchase_qty: safeNum(i.purchase_qty),
      purchase_value: safeNum(i.purchase_value),
      used_qty: safeNum(i.used_qty),
      waste_qty: safeNum(i.waste_qty),
      closing_qty: safeNum(i.closing_qty),
      closing_value: safeNum(i.closing_value),
      used_cost: safeNum(w?.used_cost),
      waste_cost: safeNum(w?.waste_cost),
      waste_ratio_percent: safeNullableNum(w?.waste_ratio_percent),
    };
  });

  const rawTrend = input.summary?.trend ?? [];
  const trend: SalesTrendPoint[] = rawTrend.map((t) => ({
    business_date: t.business_date,
    sales_revenue: safeNum(t.sales_revenue),
    stock_used_cost: safeNum(t.stock_used_cost),
    waste_cost: safeNum(t.waste_cost),
    stock_adjustment_loss: safeNum(t.stock_adjustment_loss),
    contribution_after_stock_cost: safeNum(t.contribution_after_stock_cost),
    operating_expense: safeNum(t.operating_expense),
    estimated_operating_profit: safeNum(t.estimated_operating_profit),
    waste_ratio_percent: safeNullableNum(t.waste_ratio_percent),
    estimated_operating_margin_percent: safeNullableNum(
      t.estimated_operating_margin_percent,
    ),
    purchase_cash_outflow: safeNum(t.purchase_cash_outflow),
  }));

  return {
    period: input.period,
    range: input.range,
    store: input.store,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    summary: safeSummary,
    trend,
    ledger: input.ledger ?? [],
    sellers,
    stock,
    expenses: input.expenses ?? [],
  };
}

export function paymentSummary(ledger: SalesLedgerRow[]) {
  return (["CASH", "UPI", "CARD"] as const).map((method) => {
    const rows = (ledger ?? []).filter(
      (x) => x.payment?.payment_method === method,
    );
    return {
      method,
      count: rows.length,
      total:
        rows.reduce(
          (n, x) => n + Math.round(safeNum(x.payment?.amount) * 100),
          0,
        ) / 100,
    };
  });
}

export function trendBuckets(
  period: ReportPeriod,
  points: SalesTrendPoint[],
) {
  const map = new Map<
    string,
    { label: string; sales: number; profit: number }
  >();
  for (const p of points ?? []) {
    const label =
      period === "YEARLY" || period === "QUARTERLY" || period === "LIFETIME"
        ? (p.business_date ?? "").slice(0, 7)
        : (p.business_date ?? "");
    const entry = map.get(label) ?? { label, sales: 0, profit: 0 };
    entry.sales = round(entry.sales + safeNum(p.sales_revenue));
    entry.profit = round(entry.profit + safeNum(p.estimated_operating_profit));
    map.set(label, entry);
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export const displayDate = (date: string | null) =>
  date
    ? new Intl.DateTimeFormat("en-IN", {
        timeZone: "UTC",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date(`${date}T00:00:00Z`))
    : "All time";

export function rangeLabel(range: ReportDateRange) {
  return range.from && range.to
    ? `${displayDate(range.from)} - ${displayDate(range.to)} (IST)`
    : "All recorded dates (IST)";
}

export const istTime = (date: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date)) + " IST";
