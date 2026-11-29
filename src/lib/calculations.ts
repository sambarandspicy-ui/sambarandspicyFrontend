import type { FinancialSummaryReport } from "@/types/domain";

export const round = (value: number | null | undefined, places = 2): number => {
  if (value == null || !Number.isFinite(value)) return 0;
  const [coefficient, exponent = "0"] = Math.abs(value).toString().split("e");
  const shifted = Number(`${coefficient}e${Number(exponent) + places}`);
  return (Math.sign(value) * Math.round(shifted)) / 10 ** places;
};

export function getStockStatus(
  qty: number,
  minLimit: number,
  criticalLimit: number,
): "CRITICAL" | "LOW" | "HEALTHY" {
  const safeQty = Number.isFinite(qty) ? qty : 0;
  const safeMin = Number.isFinite(minLimit) ? minLimit : 0;
  const safeCrit = Number.isFinite(criticalLimit) ? criticalLimit : 0;
  return safeQty <= safeCrit
    ? "CRITICAL"
    : safeQty <= safeMin
      ? "LOW"
      : "HEALTHY";
}

export function computeWeightedAverageCost(
  currentQty: number,
  currentAvgCost: number,
  addedQty: number,
  purchaseUnitCost: number,
) {
  if (
    [currentQty, currentAvgCost, addedQty, purchaseUnitCost].some(
      (x) => !Number.isFinite(x) || x < 0,
    ) ||
    addedQty <= 0
  ) {
    throw new RangeError("Invalid weighted average inputs");
  }
  return round(
    (currentQty * currentAvgCost + addedQty * purchaseUnitCost) /
      (currentQty + addedQty),
    4,
  );
}

export function computeFinancialSummary(
  input: Pick<
    FinancialSummaryReport,
    | "sales_revenue"
    | "stock_used_cost"
    | "waste_cost"
    | "stock_adjustment_loss"
    | "operating_expense"
    | "purchase_cash_outflow"
  >,
): FinancialSummaryReport {
  const safe = (n: number | null | undefined) =>
    n != null && Number.isFinite(n) ? n : 0;
  const sales_revenue = safe(input.sales_revenue);
  const stock_used_cost = safe(input.stock_used_cost);
  const waste_cost = safe(input.waste_cost);
  const stock_adjustment_loss = safe(input.stock_adjustment_loss);
  const operating_expense = safe(input.operating_expense);
  const purchase_cash_outflow = safe(input.purchase_cash_outflow);

  const cents = (n: number) => Math.round(n * 100);
  const contribution =
    cents(sales_revenue) -
    cents(stock_used_cost) -
    cents(waste_cost) -
    cents(stock_adjustment_loss);
  const profit = contribution - cents(operating_expense);
  const denominator = cents(stock_used_cost) + cents(waste_cost);

  return {
    ...input,
    sales_revenue,
    stock_used_cost,
    waste_cost,
    stock_adjustment_loss,
    operating_expense,
    purchase_cash_outflow,
    contribution_after_stock_cost: contribution / 100,
    estimated_operating_profit: profit / 100,
    waste_ratio_percent: denominator
      ? round((cents(waste_cost) / denominator) * 100)
      : null,
    estimated_operating_margin_percent:
      sales_revenue > 0 ? round((profit / cents(sales_revenue)) * 100) : null,
  };
}
