import type { FinancialSummaryReport, InventoryItem, InventoryUnit } from "@/types/domain";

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
  if (currentQty <= 0) {
    return round(purchaseUnitCost, 4);
  }
  return round(
    (currentQty * currentAvgCost + addedQty * purchaseUnitCost) /
      (currentQty + addedQty),
    4,
  );
}

export function calculateUnitCostFromTotal(
  lineTotal: number | null | undefined,
  quantity: number | null | undefined,
): number {
  if (
    lineTotal == null ||
    quantity == null ||
    !Number.isFinite(lineTotal) ||
    !Number.isFinite(quantity) ||
    quantity <= 0
  ) {
    return 0;
  }
  return round(lineTotal / quantity, 4);
}

export function calculateLineTotalFromUnitCost(
  unitCost: number | null | undefined,
  quantity: number | null | undefined,
): number {
  if (
    unitCost == null ||
    quantity == null ||
    !Number.isFinite(unitCost) ||
    !Number.isFinite(quantity) ||
    quantity <= 0
  ) {
    return 0;
  }
  return round(unitCost * quantity, 2);
}

export function calculateTotalBaseQuantity(
  enteredQty: number | null | undefined,
  unitQuantity?: number | null | undefined,
): number {
  const safeQty =
    enteredQty != null && Number.isFinite(enteredQty) && enteredQty > 0
      ? enteredQty
      : 0;
  const safeMultiplier =
    unitQuantity != null && Number.isFinite(unitQuantity) && unitQuantity > 0
      ? unitQuantity
      : 1;
  return round(safeQty * safeMultiplier, 3);
}

export function calculatePerPieceCost(
  totalCost: number | null | undefined,
  totalBaseQuantity: number | null | undefined,
): number {
  if (
    totalCost == null ||
    totalBaseQuantity == null ||
    !Number.isFinite(totalCost) ||
    !Number.isFinite(totalBaseQuantity) ||
    totalBaseQuantity <= 0 ||
    totalCost < 0
  ) {
    return 0;
  }
  return round(totalCost / totalBaseQuantity, 4);
}

export function calculatePackCostFromPerPiece(
  perPieceCost: number | null | undefined,
  unitQuantity?: number | null | undefined,
): number {
  if (
    perPieceCost == null ||
    !Number.isFinite(perPieceCost) ||
    perPieceCost <= 0
  ) {
    return 0;
  }
  const safeMultiplier =
    unitQuantity != null && Number.isFinite(unitQuantity) && unitQuantity > 0
      ? unitQuantity
      : 1;
  return round(perPieceCost * safeMultiplier, 4);
}

export function calculateStockAddition(
  currentQty: number | null | undefined,
  currentAvgCost: number | null | undefined,
  addedQty: number | null | undefined,
  purchaseUnitCost: number | null | undefined,
  unitQuantity?: number | null | undefined,
): {
  enteredQty: number;
  unitQuantity: number;
  totalBaseQty: number;
  addedQty: number;
  resultingQty: number;
  updatedAvgCost: number;
  perPieceCost: number;
} {
  const safeCurrentQty =
    currentQty != null && Number.isFinite(currentQty) ? currentQty : 0;
  const safeCurrentCost =
    currentAvgCost != null && Number.isFinite(currentAvgCost)
      ? currentAvgCost
      : 0;
  const safeEnteredQty =
    addedQty != null && Number.isFinite(addedQty) ? Math.max(0, addedQty) : 0;
  const safeUnitQty =
    unitQuantity != null && Number.isFinite(unitQuantity) && unitQuantity > 0
      ? unitQuantity
      : 1;
  const totalBaseQty = round(safeEnteredQty * safeUnitQty, 3);
  const safePurchaseCost =
    purchaseUnitCost != null && Number.isFinite(purchaseUnitCost)
      ? Math.max(0, purchaseUnitCost)
      : 0;

  const resultingQty = round(safeCurrentQty + totalBaseQty, 3);
  let updatedAvgCost = safeCurrentCost;

  if (totalBaseQty > 0) {
    if (safeCurrentQty <= 0) {
      updatedAvgCost = round(safePurchaseCost, 4);
    } else if (resultingQty > 0) {
      const totalValue =
        safeCurrentQty * safeCurrentCost + totalBaseQty * safePurchaseCost;
      updatedAvgCost = round(totalValue / resultingQty, 4);
    }
  }

  return {
    enteredQty: round(safeEnteredQty, 3),
    unitQuantity: safeUnitQty,
    totalBaseQty,
    addedQty: totalBaseQty,
    resultingQty,
    updatedAvgCost,
    perPieceCost: round(safePurchaseCost, 4),
  };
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

export interface DailyUnitConfig {
  mode: "WEIGHT" | "VOLUME" | "PACK_LOOSE" | "SIMPLE";
  primaryLabel: string;
  looseLabel: string | null;
  primaryMultiplier: number;
  looseDivisor: number;
  baseUnitLabel: string;
  packSize: number;
  hasLooseInput: boolean;
}

export function getUnitDisplayLabel(unit: InventoryUnit | string): string {
  switch (unit) {
    case "PIECE":
      return "PCS";
    case "LITRE":
      return "LITER";
    default:
      return unit;
  }
}

export function getDailyUnitConfig(
  item: Pick<InventoryItem, "unit" | "unit_quantity"> | undefined | null,
): DailyUnitConfig {
  if (!item) {
    return {
      mode: "SIMPLE",
      primaryLabel: "QTY",
      looseLabel: null,
      primaryMultiplier: 1,
      looseDivisor: 1,
      baseUnitLabel: "QTY",
      packSize: 1,
      hasLooseInput: false,
    };
  }
  const packSize =
    item.unit_quantity != null &&
    Number.isFinite(item.unit_quantity) &&
    item.unit_quantity > 0
      ? round(item.unit_quantity, 3)
      : 1;

  if (item.unit === "KG") {
    return {
      mode: "WEIGHT",
      primaryLabel: "KG",
      looseLabel: "g",
      primaryMultiplier: 1,
      looseDivisor: 1000,
      baseUnitLabel: "KG",
      packSize,
      hasLooseInput: true,
    };
  }
  if (item.unit === "LITRE") {
    return {
      mode: "VOLUME",
      primaryLabel: "LITER",
      looseLabel: "ml",
      primaryMultiplier: 1,
      looseDivisor: 1000,
      baseUnitLabel: "LITER",
      packSize,
      hasLooseInput: true,
    };
  }
  if ((item.unit === "PACK" || item.unit === "PIECE") && packSize > 1) {
    return {
      mode: "PACK_LOOSE",
      primaryLabel: "PACK",
      looseLabel: "PCS",
      primaryMultiplier: packSize,
      looseDivisor: 1,
      baseUnitLabel: "PCS",
      packSize,
      hasLooseInput: true,
    };
  }
  const label = getUnitDisplayLabel(item.unit);
  return {
    mode: "SIMPLE",
    primaryLabel: label,
    looseLabel: null,
    primaryMultiplier: 1,
    looseDivisor: 1,
    baseUnitLabel: label,
    packSize: 1,
    hasLooseInput: false,
  };
}

export function convertDailyEntryUnits(
  config: DailyUnitConfig,
  primaryQty: number | null | undefined,
  looseQty: number | null | undefined,
): number {
  const safePrimary =
    primaryQty != null && Number.isFinite(primaryQty) && primaryQty > 0
      ? primaryQty
      : 0;
  const safeLoose =
    config.hasLooseInput &&
    looseQty != null &&
    Number.isFinite(looseQty) &&
    looseQty > 0
      ? looseQty
      : 0;
  return round(
    safePrimary * config.primaryMultiplier + safeLoose / config.looseDivisor,
    3,
  );
}

export function splitBaseQtyToDailyUnits(
  config: DailyUnitConfig,
  baseQty: number | null | undefined,
): { primary: number; loose: number } {
  const safe =
    baseQty != null && Number.isFinite(baseQty) && baseQty > 0
      ? round(baseQty, 3)
      : 0;
  if (safe === 0) return { primary: 0, loose: 0 };

  if (config.mode === "WEIGHT" || config.mode === "VOLUME") {
    const totalSub = Math.round(safe * config.looseDivisor);
    return {
      primary: Math.floor(totalSub / config.looseDivisor),
      loose: totalSub % config.looseDivisor,
    };
  }
  if (config.mode === "PACK_LOOSE" && config.primaryMultiplier > 1) {
    const primary = Math.floor(safe / config.primaryMultiplier + 1e-9);
    const loose = round(safe - primary * config.primaryMultiplier, 3);
    return { primary, loose };
  }
  return { primary: safe, loose: 0 };
}

export function formatStockSubUnitDetail(
  quantity: number | null | undefined,
  unit: InventoryUnit | string,
  unitQuantity?: number | null,
): string | null {
  if (quantity == null || !Number.isFinite(quantity)) return null;
  const absQty = Math.abs(round(quantity, 3));
  if (absQty === 0) return null;

  const packSize =
    unitQuantity != null && Number.isFinite(unitQuantity) && unitQuantity > 1
      ? round(unitQuantity, 3)
      : 1;

  if (unit === "KG") {
    const totalGrams = Math.round(absQty * 1000);
    const wholeKg = Math.floor(totalGrams / 1000);
    const remGrams = totalGrams % 1000;
    const parts: string[] = [];
    if (remGrams > 0) {
      parts.push(wholeKg > 0 ? `${wholeKg} KG ${remGrams} g` : `${remGrams} g`);
    }
    if (packSize > 1) {
      parts.push(`${round(absQty / packSize, 2)} packs`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }

  if (unit === "LITRE") {
    const totalMl = Math.round(absQty * 1000);
    const wholeL = Math.floor(totalMl / 1000);
    const remMl = totalMl % 1000;
    const parts: string[] = [];
    if (remMl > 0) {
      parts.push(wholeL > 0 ? `${wholeL} L ${remMl} ml` : `${remMl} ml`);
    }
    if (packSize > 1) {
      parts.push(`${round(absQty / packSize, 2)} packs`);
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }

  if ((unit === "PACK" || unit === "PIECE") && packSize > 1) {
    const wholePacks = Math.floor(absQty / packSize + 1e-9);
    const remPcs = round(absQty - wholePacks * packSize, 3);
    const packsTotal = round(absQty / packSize, 2);
    if (wholePacks > 0 && remPcs > 0) {
      return `${wholePacks} pack${wholePacks === 1 ? "" : "s"} + ${remPcs} PCS (${packsTotal} packs)`;
    }
    if (wholePacks > 0) {
      return `${packsTotal} pack${packsTotal === 1 ? "" : "s"}`;
    }
    return `${remPcs} PCS (${packsTotal} packs)`;
  }

  return null;
}

export function calculateItemStockValue(
  currentQty: number | null | undefined,
  avgUnitCost: number | null | undefined,
): number {
  const safeQty =
    currentQty != null && Number.isFinite(currentQty)
      ? Math.max(0, currentQty)
      : 0;
  const safeCost =
    avgUnitCost != null && Number.isFinite(avgUnitCost)
      ? Math.max(0, avgUnitCost)
      : 0;
  return round(safeQty * safeCost, 2);
}

export function calculateTotalStockValue(
  items:
    | readonly Pick<InventoryItem, "current_qty" | "avg_unit_cost" | "is_active">[]
    | null
    | undefined,
  includeInactive = false,
): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let totalPaise = 0;
  for (const item of items) {
    if (!item) continue;
    if (!includeInactive && item.is_active === false) continue;
    totalPaise += Math.round(
      calculateItemStockValue(item.current_qty, item.avg_unit_cost) * 100,
    );
  }
  return totalPaise / 100;
}
