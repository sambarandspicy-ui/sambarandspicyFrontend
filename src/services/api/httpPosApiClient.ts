import type * as D from "@/types/domain";
import type {
  PosApiClient,
  CategoryInput,
  MenuItemInput,
  InventoryInput,
  BillInput,
  CheckoutInput,
  PurchaseInput,
  DailyEntryInput,
  AdjustmentInput,
  ExpenseInput,
} from "./types";
import { ApiError } from "@/types/api";
import { notifySessionExpired } from "./session";

type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  ignoreSessionExpiry?: boolean;
  skipRefresh?: boolean;
  response?: "blob";
  signal?: AbortSignal;
};

function csrfCookie() {
  if (typeof document === "undefined") return null;
  const entry = document.cookie
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("XSRF-TOKEN="));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice("XSRF-TOKEN=".length));
  } catch {
    return null;
  }
}

function query(range?: D.ReportDateRange) {
  const p = new URLSearchParams();
  if (range?.from) p.set("from", range.from);
  if (range?.to) p.set("to", range.to);
  const s = p.toString();
  return s ? `?${s}` : "";
}

type WireBillDetail = D.BillDetail & { client_bill_id?: string | null };

function mapBillDetail(raw: WireBillDetail): D.BillDetail {
  if (!raw || typeof raw !== "object") return raw;
  const clientBillId = raw.clientBillId ?? raw.client_bill_id ?? undefined;
  if (clientBillId === undefined) return raw;
  return { ...raw, clientBillId };
}

function serializeCheckoutBody(input: CheckoutInput) {
  const { clientBillId, clientBillNumber, clientCreatedAt, ...rest } = input;
  return {
    ...rest,
    ...(clientBillId !== undefined ? { client_bill_id: clientBillId } : {}),
    ...(clientBillNumber !== undefined ? { client_bill_number: clientBillNumber } : {}),
    ...(clientCreatedAt !== undefined ? { client_created_at: clientCreatedAt } : {}),
  };
}

export class HttpPosApiClient implements PosApiClient {
  private refreshInFlight: Promise<boolean> | null = null;
  private csrfInFlight: Promise<string> | null = null;
  private csrfToken: string | null = null;
  private expiryNotified = false;
  private loggingOut = false;

  constructor(
    private baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ||
      "/api/v1",
  ) {
    this.baseUrl = this.baseUrl.replace(/\/+$/, "");
  }

  private async ensureCsrf(): Promise<string> {
    const existing = csrfCookie() ?? this.csrfToken;
    if (existing) return existing;
    if (!this.csrfInFlight) {
      this.csrfInFlight = (async () => {
        let response: Response;
        try {
          response = await fetch(`${this.baseUrl}/auth/csrf`, {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
          });
        } catch {
          throw new ApiError(
            "NETWORK_ERROR",
            "Could not reach the server. Check your connection and retry.",
            0,
          );
        }
        if (!response.ok)
          throw new ApiError(
            "CSRF_UNAVAILABLE",
            "Could not establish a secure session. Please retry.",
            response.status,
          );
        const body = (await response.json()) as { token?: string };
        const token = csrfCookie() ?? body.token;
        if (!token)
          throw new ApiError(
            "CSRF_UNAVAILABLE",
            "Could not establish a secure session. Please retry.",
            502,
          );
        this.csrfToken = token;
        return token;
      })().finally(() => {
        this.csrfInFlight = null;
      });
    }
    return this.csrfInFlight;
  }

  private async refreshSession(): Promise<boolean> {
    if (!this.refreshInFlight) {
      const refresh = async () => {
        const token = await this.ensureCsrf();
        let response: Response;
        try {
          response = await fetch(`${this.baseUrl}/auth/refresh`, {
            method: "POST",
            credentials: "include",
            headers: { Accept: "application/json", "X-XSRF-TOKEN": token },
          });
        } catch {
          throw new ApiError(
            "NETWORK_ERROR",
            "Could not reach the server. Check your connection and retry.",
            0,
          );
        }
        if (response.status === 401) return false;
        if (!response.ok)
          throw new ApiError(
            "REFRESH_FAILED",
            "Could not restore the session. Please retry.",
            response.status,
          );
        this.expiryNotified = false;
        return true;
      };
      this.refreshInFlight = this.withSessionLock(refresh).finally(() => {
        this.refreshInFlight = null;
      });
    }
    return this.refreshInFlight;
  }

  private async withSessionLock<T>(action: () => Promise<T>): Promise<T> {
    if (typeof navigator !== "undefined" && navigator.locks) {
      return await navigator.locks.request(
        "sambar-spicy-session-refresh",
        action,
      );
    }
    return action();
  }

  private async request<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    const method = options.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: options.response === "blob" ? "*/*" : "application/json",
      ...options.headers,
    };
    if (method !== "GET" && method !== "HEAD") {
      headers["X-XSRF-TOKEN"] = await this.ensureCsrf();
    }
    const multipart =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !multipart) {
      headers["Content-Type"] = "application/json";
    }

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        method,
        credentials: "include",
        headers,
        signal: options.signal,
        body:
          options.body === undefined
            ? undefined
            : multipart
              ? (options.body as FormData)
              : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError(
        "NETWORK_ERROR",
        "Could not reach the server. Check your connection and retry.",
        0,
      );
    }

    if (
      res.status === 401 &&
      !options.skipRefresh &&
      !this.loggingOut &&
      path !== "/auth/login" &&
      path !== "/auth/logout"
    ) {
      if (await this.refreshSession()) {
        return this.request<T>(path, { ...options, skipRefresh: true });
      }
    }

    if (!res.ok) {
      let body: {
        code?: string;
        error?: string;
        message?: string;
        fieldErrors?: Record<string, string>;
        requestId?: string;
      } = {};
      try {
        body = await res.json();
      } catch {}
      if (
        res.status === 401 &&
        !options.ignoreSessionExpiry &&
        !this.loggingOut &&
        !this.expiryNotified
      ) {
        this.expiryNotified = true;
        notifySessionExpired();
      }
      const message =
        body.message?.trim() ||
        body.error?.trim() ||
        "The request could not be completed.";
      throw new ApiError(
        body.code ?? `HTTP_${res.status}`,
        message,
        res.status,
        body.fieldErrors,
        body.requestId ?? res.headers.get("x-request-id") ?? undefined,
      );
    }

    if (options.response === "blob") {
      return (await res.blob()) as T;
    }
    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    try {
      return (text ? JSON.parse(text) : undefined) as T;
    } catch {
      throw new ApiError(
        "INVALID_RESPONSE",
        "The server returned an invalid response.",
        502,
      );
    }
  }

  async login(username: string, password: string) {
    const res = await this.request<D.User | { user: D.User }>("/auth/login", {
      method: "POST",
      body: { username, password },
      ignoreSessionExpiry: true,
    });
    const user = (
      res && typeof res === "object" && "user" in res ? res.user : res
    ) as D.User;
    this.expiryNotified = false;
    this.loggingOut = false;
    return user;
  }

  async logout() {
    this.loggingOut = true;
    try {
      if (this.refreshInFlight) await this.refreshInFlight.catch(() => false);
      await this.withSessionLock(() =>
        this.request<void>("/auth/logout", {
          method: "POST",
          ignoreSessionExpiry: true,
          skipRefresh: true,
        }),
      );
    } catch (error) {
      this.loggingOut = false;
      throw error;
    }
  }

  async getMe() {
    try {
      const user = await this.request<D.User>("/auth/me", {
        ignoreSessionExpiry: true,
      });
      return user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        return null;
      }
      throw e;
    }
  }

  // --- Real MySQL Menu & Category Integration ---
  async getPublicMenu() {
    try {
      return await this.request<D.PublicMenu>("/public/menu", { ignoreSessionExpiry: true, skipRefresh: true });
    } catch (error) {
      // A guest must never be redirected to staff login if this endpoint is
      // unavailable or an older backend rejects anonymous access.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403))
        throw new ApiError("PUBLIC_MENU_UNAVAILABLE", "The customer menu is unavailable.", 503);
      throw error;
    }
  }
  getCategories() {
    return this.request<D.Category[]>("/categories");
  }
  createCategory(input: CategoryInput) {
    return this.request<D.Category>("/categories", {
      method: "POST",
      body: input,
    });
  }
  updateCategory(id: number, input: Partial<CategoryInput>) {
    return this.request<D.Category>(`/categories/${id}`, {
      method: "PATCH",
      body: input,
    });
  }
  deleteCategory(id: number) {
    return this.request<void>(`/categories/${id}`, { method: "DELETE" });
  }

  getMenuItems(params?: { categoryId?: number; search?: string }) {
    const p = new URLSearchParams();
    if (params?.categoryId) p.set("categoryId", String(params.categoryId));
    if (params?.search) p.set("search", params.search);
    const qs = p.toString();
    return this.request<D.MenuItem[]>(`/menu-items${qs ? `?${qs}` : ""}`);
  }
  getMenuItemById(id: number) {
    return this.request<D.MenuItem>(`/menu-items/${id}`);
  }
  getMenuItemsByCategory(categoryId: number) {
    return this.request<D.MenuItem[]>(`/menu-items/category/${categoryId}`);
  }
  searchMenuItems(query: string) {
    return this.request<D.MenuItem[]>(
      `/menu-items/search?name=${encodeURIComponent(query)}`,
    );
  }
  createMenuItem(input: MenuItemInput) {
    return this.request<D.MenuItem>("/menu-items", {
      method: "POST",
      body: input,
    });
  }
  updateMenuItem(id: number, input: Partial<MenuItemInput>) {
    return this.request<D.MenuItem>(`/menu-items/${id}`, {
      method: "PATCH",
      body: input,
    });
  }
  deleteMenuItem(id: number) {
    return this.request<void>(`/menu-items/${id}`, { method: "DELETE" });
  }

  // --- Phased Fallback for Modules Pending Backend Controller Development ---
  async holdBill(input: BillInput) {
    return mapBillDetail(
      await this.request<WireBillDetail>("/bills/hold", {
        method: "POST",
        body: input,
      }),
    );
  }
  async getHeldBills() {
    const bills = await this.request<WireBillDetail[]>("/bills/held");
    return bills.map(mapBillDetail);
  }
  async getBillById(id: number) {
    return mapBillDetail(await this.request<WireBillDetail>(`/bills/${id}`));
  }
  getBillingCapabilities() {
    return this.request<{ round_off: boolean }>("/bills/capabilities");
  }
  async listBills(range?: D.ReportDateRange) {
    const bills = await this.request<WireBillDetail[]>(`/bills${query(range)}`);
    return bills.map(mapBillDetail);
  }
  async cancelBill(id: number, reason: string) {
    return mapBillDetail(
      await this.request<WireBillDetail>(`/bills/${id}/cancel`, {
        method: "POST",
        body: { reason },
      }),
    );
  }
  async cancelHeldBill(id: number, reason: string) {
    return this.cancelBill(id, reason);
  }
  async deleteBill(id: number) {
    return this.request<void>(`/bills/${id}`, { method: "DELETE" });
  }
  async checkoutBill(input: CheckoutInput) {
    // The server deduplicates this key. A lost response may mean the payment
    // committed, so repeat exactly the same request once before asking the
    // cashier to intervene.
    const body = serializeCheckoutBody(input);
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await Promise.race([
          this.request<WireBillDetail>("/bills/checkout", {
            method: "POST",
            body,
            headers: { "Idempotency-Key": input.checkout_key },
            signal: controller.signal,
          }),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => {
              controller.abort();
              reject(new ApiError("NETWORK_ERROR", "Checkout response timed out.", 0));
            }, 12_000);
          }),
        ]);
        return mapBillDetail(raw);
      } catch (error) {
        const retryable = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
        if (attempt > 0 || !retryable) throw error;
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
    }
    throw new ApiError("NETWORK_ERROR", "Could not confirm checkout. Retry the same request.", 0);
  }
  logBillReprint(id: number) {
    return this.request<void>(`/bills/${id}/reprint`, { method: "POST" });
  }

  async getInventoryItems() {
    const raw = await this.request<any[]>("/inventory/items");
    return (raw ?? []).map((i) => ({
      id: i.id,
      name: i.name ?? "",
      sku: i.sku ?? null,
      unit: i.unit ?? "",
      current_qty: Number(i.current_qty ?? i.currentQty ?? 0) || 0,
      avg_unit_cost: Number(i.avg_unit_cost ?? i.avgUnitCost ?? 0) || 0,
      min_limit_qty: Number(i.min_limit_qty ?? i.minLimitQty ?? 0) || 0,
      critical_limit_qty: Number(i.critical_limit_qty ?? i.criticalLimitQty ?? 0) || 0,
      is_active: Boolean(i.is_active ?? i.isActive ?? true),
      created_at: i.created_at ?? i.createdAt ?? "",
      updated_at: i.updated_at ?? i.updatedAt ?? "",
    }));
  }
  createInventoryItem(input: InventoryInput) {
    return this.request<D.InventoryItem>("/inventory/items", {
      method: "POST",
      body: input,
    });
  }
  updateInventoryItem(
    id: number,
    input: Partial<Omit<InventoryInput, "current_qty" | "avg_unit_cost">>,
  ) {
    return this.request<D.InventoryItem>(`/inventory/items/${id}`, {
      method: "PATCH",
      body: input,
    });
  }
  async getPurchases(): Promise<(D.StockPurchase & { lines: D.StockPurchaseLine[] })[]> {
    const raw = await this.request<any[]>("/inventory/purchases");
    return (raw ?? []).map((p) => ({
      id: p.id,
      purchase_reference: p.purchase_reference ?? p.purchaseReference ?? p.purchase_number ?? null,
      supplier_name: p.supplier_name ?? p.supplierName ?? null,
      business_date: p.business_date ?? p.businessDate ?? "",
      total_amount: Number(p.total_amount ?? p.totalAmount ?? 0) || 0,
      notes: p.notes ?? null,
      created_by: p.created_by ?? p.createdBy ?? 1,
      created_at: p.created_at ?? p.createdAt ?? "",
      lines: Array.isArray(p.lines)
        ? p.lines.map((l: any) => ({
            id: l.id,
            purchase_id: l.purchase_id ?? l.purchaseId ?? p.id,
            inventory_item_id: l.inventory_item_id ?? l.inventoryItemId,
            quantity: Number(l.quantity ?? 0) || 0,
            unit_cost: Number(l.unit_cost ?? l.unitCost ?? 0) || 0,
            line_total: Number(l.line_total ?? l.lineTotal ?? 0) || 0,
          }))
        : [],
    }));
  }
  createPurchase(input: PurchaseInput) {
    return this.request<D.StockPurchase>("/inventory/purchases", {
      method: "POST",
      body: input,
    });
  }
  async getDailyEntries(): Promise<D.StockDailyEntry[]> {
    const raw = await this.request<any[]>("/inventory/daily-entries");
    return (raw ?? []).map((e) => ({
      id: e.id,
      request_key: e.request_key ?? e.requestKey ?? null,
      business_date: e.business_date ?? e.businessDate ?? "",
      inventory_item_id: e.inventory_item_id ?? e.inventoryItemId ?? 0,
      used_qty: Number(e.used_qty ?? e.usedQty ?? 0) || 0,
      wasted_qty: Number(e.wasted_qty ?? e.wastedQty ?? 0) || 0,
      notes: e.notes ?? null,
      created_by: e.created_by ?? e.createdBy ?? e.recorded_by ?? 1,
      posted_at: e.posted_at ?? e.postedAt ?? e.created_at ?? "",
    }));
  }
  createDailyEntry(input: DailyEntryInput) {
    return this.request<D.StockDailyEntry>("/inventory/daily-entries", {
      method: "POST",
      body: input,
      headers: input.request_key
        ? { "Idempotency-Key": input.request_key }
        : undefined,
    });
  }
  async getStockMovements(): Promise<D.StockMovement[]> {
    const raw = await this.request<any[]>("/inventory/movements");
    return (raw ?? []).map((m) => ({
      id: m.id,
      inventory_item_id: m.inventory_item_id ?? m.inventoryItemId ?? 0,
      business_date: m.business_date ?? m.businessDate ?? "",
      movement_type: m.movement_type ?? m.movementType ?? "PURCHASE",
      quantity_delta: Number(m.quantity_delta ?? m.quantityDelta ?? m.quantity ?? 0) || 0,
      cost_per_unit_snapshot: Number(m.cost_per_unit_snapshot ?? m.costPerUnitSnapshot ?? m.unit_cost ?? 0) || 0,
      cost_amount: Number(m.cost_amount ?? m.costAmount ?? m.total_cost ?? 0) || 0,
      balance_after: Number(m.balance_after ?? m.balanceAfter ?? 0) || 0,
      purchase_line_id: m.purchase_line_id ?? m.purchaseLineId ?? null,
      daily_entry_id: m.daily_entry_id ?? m.dailyEntryId ?? null,
      notes: m.notes ?? null,
      recorded_by: m.recorded_by ?? m.recordedBy ?? m.created_by ?? 1,
      recorded_at: m.recorded_at ?? m.recordedAt ?? m.created_at ?? "",
    }));
  }
  createStockAdjustment(input: AdjustmentInput) {
    return this.request<D.StockMovement>("/inventory/adjustments", {
      method: "POST",
      body: input,
    });
  }

  async getFinancialSummary(range: D.ReportDateRange): Promise<D.FinancialSummaryReport & { trend: D.SalesTrendPoint[] }> {
    const raw = await this.request<any>(`/reports/summary${query(range)}`);
    return {
      sales_revenue: Number(raw?.sales_revenue ?? raw?.salesRevenue ?? 0) || 0,
      stock_used_cost: Number(raw?.stock_used_cost ?? raw?.stockUsedCost ?? 0) || 0,
      waste_cost: Number(raw?.waste_cost ?? raw?.wasteCost ?? 0) || 0,
      stock_adjustment_loss: Number(raw?.stock_adjustment_loss ?? raw?.stockAdjustmentLoss ?? 0) || 0,
      operating_expense: Number(raw?.operating_expense ?? raw?.operatingExpense ?? 0) || 0,
      purchase_cash_outflow: Number(raw?.purchase_cash_outflow ?? raw?.purchaseCashOutflow ?? 0) || 0,
      contribution_after_stock_cost: Number(raw?.contribution_after_stock_cost ?? raw?.contributionAfterStockCost ?? 0) || 0,
      estimated_operating_profit: Number(raw?.estimated_operating_profit ?? raw?.estimatedOperatingProfit ?? 0) || 0,
      waste_ratio_percent: raw?.waste_ratio_percent != null ? Number(raw.waste_ratio_percent) : raw?.wasteRatioPercent != null ? Number(raw.wasteRatioPercent) : null,
      estimated_operating_margin_percent: raw?.estimated_operating_margin_percent != null ? Number(raw.estimated_operating_margin_percent) : raw?.estimatedOperatingMarginPercent != null ? Number(raw.estimatedOperatingMarginPercent) : null,
      trend: Array.isArray(raw?.trend)
        ? raw.trend.map((t: any) => ({
            business_date: t.business_date ?? t.businessDate ?? "",
            sales_revenue: Number(t.sales_revenue ?? t.salesRevenue ?? 0) || 0,
            stock_used_cost: Number(t.stock_used_cost ?? t.stockUsedCost ?? 0) || 0,
            waste_cost: Number(t.waste_cost ?? t.wasteCost ?? 0) || 0,
            stock_adjustment_loss: Number(t.stock_adjustment_loss ?? t.stockAdjustmentLoss ?? 0) || 0,
            operating_expense: Number(t.operating_expense ?? t.operatingExpense ?? 0) || 0,
            contribution_after_stock_cost: Number(t.contribution_after_stock_cost ?? t.contributionAfterStockCost ?? 0) || 0,
            estimated_operating_profit: Number(t.estimated_operating_profit ?? t.estimatedOperatingProfit ?? 0) || 0,
            waste_ratio_percent: t.waste_ratio_percent != null ? Number(t.waste_ratio_percent) : t.wasteRatioPercent != null ? Number(t.wasteRatioPercent) : null,
            estimated_operating_margin_percent: t.estimated_operating_margin_percent != null ? Number(t.estimated_operating_margin_percent) : t.estimatedOperatingMarginPercent != null ? Number(t.estimatedOperatingMarginPercent) : null,
            purchase_cash_outflow: Number(t.purchase_cash_outflow ?? t.purchaseCashOutflow ?? 0) || 0,
          }))
        : [],
    };
  }
  getSalesLedger(range: D.ReportDateRange) {
    return this.request<D.SalesLedgerRow[]>(`/reports/sales${query(range)}`);
  }
  async getMenuItemSales(range: D.ReportDateRange): Promise<D.MenuItemSalesRow[]> {
    const raw = await this.request<any[]>(`/reports/items${query(range)}`);
    return (raw ?? []).map((item) => ({
      business_date: item.business_date ?? item.businessDate ?? "",
      menu_item_id: item.menu_item_id ?? item.menuItemId ?? 0,
      item_name: item.item_name ?? item.itemName ?? "",
      quantity_sold: Number(item.quantity_sold ?? item.quantitySold ?? 0) || 0,
      sales_revenue: Number(item.sales_revenue ?? item.salesRevenue ?? 0) || 0,
      estimated_item_cost: item.estimated_item_cost != null ? Number(item.estimated_item_cost) : item.estimatedItemCost != null ? Number(item.estimatedItemCost) : null,
      estimated_item_profit: item.estimated_item_profit != null ? Number(item.estimated_item_profit) : item.estimatedItemProfit != null ? Number(item.estimatedItemProfit) : null,
      quantity_missing_cost: Number(item.quantity_missing_cost ?? item.quantityMissingCost ?? 0) || 0,
    }));
  }
  async getInventorySummary(range: D.ReportDateRange): Promise<D.InventorySummaryRow[]> {
    const raw = await this.request<any[]>(`/reports/inventory${query(range)}`);
    return (raw ?? []).map((row) => ({
      inventory_item_id: row.inventory_item_id ?? row.inventoryItemId ?? 0,
      name: row.name ?? "",
      unit: (row.unit ?? "PIECE") as D.InventoryUnit,
      opening_qty: Number(row.opening_qty ?? row.openingQty ?? 0) || 0,
      opening_value: Number(row.opening_value ?? row.openingValue ?? 0) || 0,
      purchase_qty: Number(row.purchase_qty ?? row.purchaseQty ?? 0) || 0,
      purchase_value: Number(row.purchase_value ?? row.purchaseValue ?? 0) || 0,
      used_qty: Number(row.used_qty ?? row.usedQty ?? 0) || 0,
      waste_qty: Number(row.waste_qty ?? row.wasteQty ?? 0) || 0,
      adjustment_qty: Number(row.adjustment_qty ?? row.adjustmentQty ?? 0) || 0,
      closing_qty: Number(row.closing_qty ?? row.closingQty ?? 0) || 0,
      closing_value: Number(row.closing_value ?? row.closingValue ?? 0) || 0,
    }));
  }
  async getWasteAnalysis(range: D.ReportDateRange): Promise<D.WasteAnalysisRow[]> {
    const raw = await this.request<any[]>(`/reports/waste${query(range)}`);
    return (raw ?? []).map((row) => ({
      inventory_item_id: row.inventory_item_id ?? row.inventoryItemId ?? 0,
      name: row.name ?? "",
      unit: (row.unit ?? "PIECE") as D.InventoryUnit,
      used_qty: Number(row.used_qty ?? row.usedQty ?? 0) || 0,
      used_cost: Number(row.used_cost ?? row.usedCost ?? 0) || 0,
      waste_qty: Number(row.waste_qty ?? row.wasteQty ?? 0) || 0,
      waste_cost: Number(row.waste_cost ?? row.wasteCost ?? 0) || 0,
      waste_ratio_percent: row.waste_ratio_percent != null ? Number(row.waste_ratio_percent) : row.wasteRatioPercent != null ? Number(row.wasteRatioPercent) : null,
    }));
  }
  async getOperatingExpenses(range: D.ReportDateRange): Promise<D.OperatingExpense[]> {
    const raw = await this.request<any[]>(`/operating-expenses${query(range)}`);
    return (raw ?? []).map((exp) => ({
      id: exp.id ?? 0,
      business_date: exp.business_date ?? exp.businessDate ?? "",
      expense_category: exp.expense_category ?? exp.expenseCategory ?? "OTHER",
      description: exp.description ?? "",
      amount: Number(exp.amount ?? 0) || 0,
      created_by: exp.created_by ?? exp.createdBy ?? 0,
      created_at: exp.created_at ?? exp.createdAt ?? "",
    }));
  }
  createOperatingExpense(input: ExpenseInput) {
    return this.request<D.OperatingExpense>("/operating-expenses", {
      method: "POST",
      body: input,
    });
  }

  getStoreSettings() {
    return this.request<D.StoreSettings>("/store");
  }
  updateStoreSettings(
    input: Partial<
      Pick<
        D.StoreSettings,
        "store_name" | "address" | "phone" | "receipt_footer"
      >
    >,
  ) {
    return this.request<D.StoreSettings>("/admin/store", {
      method: "PATCH",
      body: input,
    });
  }
  getUsers() {
    return this.request<D.User[]>("/admin/users");
  }
  updateUser(
    id: number,
    input: Partial<Pick<D.User, "username" | "full_name" | "is_active">>,
  ) {
    return this.request<D.User>(`/admin/users/${id}`, {
      method: "PATCH",
      body: input,
    });
  }
  resetUserPassword(id: number, password: string) {
    return this.request<void>(`/admin/users/${id}/reset-password`, {
      method: "POST",
      body: { password },
    });
  }
  getNotifications() {
    return this.request<D.Notification[]>("/notifications");
  }
  markNotificationRead(id: number) {
    return this.request<D.Notification>(`/notifications/${id}/read`, {
      method: "POST",
    });
  }
  getAuditLogs() {
    return this.request<D.AuditLog[]>("/admin/audit-logs");
  }

  private upload(path: string, file: File) {
    const form = new FormData();
    form.append("file", file);
    return this.request<{ image_path: string }>(path, {
      method: "POST",
      body: form,
    });
  }
  uploadCategoryImage(id: number, file: File) {
    return this.upload(`/categories/${id}/image`, file);
  }
  uploadMenuItemImage(id: number, file: File) {
    return this.upload(`/menu-items/${id}/image`, file);
  }
  downloadReport(
    type: string,
    format: "xlsx" | "pdf",
    range: D.ReportDateRange,
  ) {
    const params = new URLSearchParams({ type, format });
    if (range.from) params.set("from", range.from);
    if (range.to) params.set("to", range.to);
    return this.request<Blob>(`/reports/export?${params}`, {
      response: "blob",
    });
  }
}
