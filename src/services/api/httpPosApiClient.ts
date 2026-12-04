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
  PaginationParams,
  PaginatedResponse,
  CategoryPageParams,
  MenuItemPageParams,
  BillPageParams,
  BillHistoryParams,
  InventoryPageParams,
  PurchasePageParams,
  DailyEntryPageParams,
  StockMovementPageParams,
  AuditLogPageParams,
  LoginOutcome,
  SessionStatusResponse,
  TakeoverStatusResponse,
} from "./types";
import { ApiError } from "@/types/api";
import { calculateItemStockValue } from "@/lib/calculations";
import { getDeviceIdentity } from "./device";
import { notifySessionExpired, type SessionExpiryReason } from "./session";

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

function buildQuery(params: Record<string, string | number | boolean | null | undefined>) {
  const p = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== "") {
      p.set(key, String(val));
    }
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

function query(range?: D.ReportDateRange, pagination?: PaginationParams) {
  return buildQuery({
    from: range?.from,
    to: range?.to,
    page: pagination?.page,
    size: pagination?.size,
  });
}

function pageQuery(pagination?: PaginationParams) {
  return query(undefined, pagination);
}

function mapInventoryItem(i: any): D.InventoryItem {
  const current_qty = Number(i.current_qty ?? i.currentQty ?? 0) || 0;
  const avg_unit_cost = Number(i.avg_unit_cost ?? i.avgUnitCost ?? 0) || 0;
  const rawStockValue = i.stock_value ?? i.stockValue;
  const parsedStockValue =
    rawStockValue != null && Number.isFinite(Number(rawStockValue))
      ? Number(rawStockValue)
      : calculateItemStockValue(current_qty, avg_unit_cost);
  return {
    id: i.id,
    name: i.name ?? "",
    sku: i.sku ?? null,
    unit: i.unit ?? "",
    current_qty,
    unit_quantity: Number(i.unit_quantity ?? i.unitQuantity ?? 1) || 1,
    opening_balance_value:
      i.opening_balance_value != null
        ? Number(i.opening_balance_value)
        : i.openingBalanceValue != null
          ? Number(i.openingBalanceValue)
          : null,
    avg_unit_cost,
    stock_value: parsedStockValue,
    min_limit_qty: Number(i.min_limit_qty ?? i.minLimitQty ?? 0) || 0,
    critical_limit_qty: Number(i.critical_limit_qty ?? i.criticalLimitQty ?? 0) || 0,
    is_active: Boolean(i.is_active ?? i.isActive ?? true),
    created_at: i.created_at ?? i.createdAt ?? "",
    updated_at: i.updated_at ?? i.updatedAt ?? "",
  };
}

function mapPurchase(p: any): D.StockPurchase & { lines: D.StockPurchaseLine[] } {
  return {
    id: p.id,
    purchase_reference: p.purchase_reference ?? p.purchaseReference ?? p.purchase_number ?? null,
    supplier_name: p.supplier_name ?? p.supplierName ?? null,
    business_date: p.business_date ?? p.businessDate ?? "",
    total_amount: Number(p.total_amount ?? p.totalAmount ?? 0) || 0,
    notes: p.notes ?? null,
    created_by: p.created_by ?? p.createdBy ?? 1,
    created_by_name: p.created_by_name ?? p.createdByName ?? null,
    created_at: p.created_at ?? p.createdAt ?? "",
    lines: Array.isArray(p.lines)
      ? p.lines.map((l: any) => ({
        id: l.id,
        purchase_id: l.purchase_id ?? l.purchaseId ?? p.id,
        inventory_item_id: l.inventory_item_id ?? l.inventoryItemId,
        quantity: Number(l.quantity ?? 0) || 0,
        unit_quantity: Number(l.unit_quantity ?? l.unitQuantity ?? 1) || 1,
        unit_cost: Number(l.unit_cost ?? l.unitCost ?? 0) || 0,
        line_total: Number(l.line_total ?? l.lineTotal ?? 0) || 0,
      }))
      : [],
  };
}

function mapDailyEntry(e: any): D.StockDailyEntry {
  return {
    id: e.id,
    request_key: e.request_key ?? e.requestKey ?? null,
    business_date: e.business_date ?? e.businessDate ?? "",
    inventory_item_id: e.inventory_item_id ?? e.inventoryItemId ?? 0,
    used_qty: Number(e.used_qty ?? e.usedQty ?? e.used_quantity ?? e.usedQuantity ?? 0) || 0,
    wasted_qty: Number(e.wasted_qty ?? e.wastedQty ?? e.wasted_quantity ?? e.wastedQuantity ?? 0) || 0,
    notes: e.notes ?? null,
    created_by: e.created_by ?? e.createdBy ?? e.recorded_by ?? 1,
    created_by_name: e.created_by_name ?? e.createdByName ?? e.recorded_by_name ?? e.recordedByName ?? null,
    posted_at: e.posted_at ?? e.postedAt ?? e.created_at ?? "",
  };
}

function mapStockMovement(m: any): D.StockMovement {
  return {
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
    recorded_by_name: m.recorded_by_name ?? m.recordedByName ?? m.created_by_name ?? m.createdByName ?? null,
    recorded_at: m.recorded_at ?? m.recordedAt ?? m.created_at ?? "",
  };
}

function mapOperatingExpense(exp: any): D.OperatingExpense {
  return {
    id: exp.id ?? 0,
    business_date: exp.business_date ?? exp.businessDate ?? "",
    expense_category: exp.expense_category ?? exp.expenseCategory ?? "OTHER",
    description: exp.description ?? "",
    amount: Number(exp.amount ?? 0) || 0,
    created_by: exp.created_by ?? exp.createdBy ?? 0,
    created_by_name: exp.created_by_name ?? exp.createdByName ?? null,
    created_at: exp.created_at ?? exp.createdAt ?? "",
  };
}

type WireBillDetail = D.BillDetail & { client_bill_id?: string | null };

// Older servers returned UTC bill timestamps without their UTC suffix.
function normalizeBillTimestamp(value: string | null | undefined) {
  return value && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)
    ? `${value}Z`
    : value;
}

function mapBillDetail(raw: WireBillDetail): D.BillDetail {
  if (!raw || typeof raw !== "object") return raw;
  const clientBillId = raw.clientBillId ?? raw.client_bill_id ?? undefined;
  const rawAny = raw as any;
  const cashierName = rawAny.cashier_name ?? rawAny.cashierName ?? raw.cashier_name ?? "System";
  const note = rawAny.note ?? rawAny.notes ?? raw.note ?? null;
  return {
    ...raw,
    created_at: normalizeBillTimestamp(raw.created_at) ?? "",
    held_at: normalizeBillTimestamp(raw.held_at) ?? null,
    paid_at: normalizeBillTimestamp(raw.paid_at) ?? null,
    cancelled_at: normalizeBillTimestamp(raw.cancelled_at) ?? null,
    updated_at: normalizeBillTimestamp(raw.updated_at) ?? "",
    ...(clientBillId !== undefined ? { clientBillId } : {}),
    cashier_name: cashierName || "System",
    note: typeof note === "string" ? note.trim() || null : null,
  };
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
    const { data } = await this.requestWithMeta<T>(path, options);
    return data;
  }

  private async requestWithMeta<T>(
    path: string,
    options: RequestOptions = {},
  ): Promise<{ data: T; headers: Headers }> {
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

    type ErrorBody = {
      code?: string;
      error?: string;
      message?: string;
      fieldErrors?: Record<string, string>;
      requestId?: string;
    };
    let preParsed401Body: ErrorBody | null = null;

    if (
      res.status === 401 &&
      !options.skipRefresh &&
      !this.loggingOut &&
      path !== "/auth/login" &&
      path !== "/auth/logout"
    ) {
      try {
        preParsed401Body = (await res.clone().json()) as ErrorBody;
      } catch { }
      const body401: ErrorBody | null = preParsed401Body;
      const takenOver =
        body401?.code === "SESSION_TAKEN_OVER" ||
        body401?.error === "SESSION_TAKEN_OVER";
      if (!takenOver && (await this.refreshSession())) {
        return this.requestWithMeta<T>(path, { ...options, skipRefresh: true });
      }
    }

    if (!res.ok) {
      let body: ErrorBody = preParsed401Body ?? {};
      if (!preParsed401Body) {
        try {
          body = await res.json();
        } catch { }
      }
      if (
        res.status === 401 &&
        !options.ignoreSessionExpiry &&
        !this.loggingOut &&
        !this.expiryNotified
      ) {
        this.expiryNotified = true;
        const reason: SessionExpiryReason =
          body.code === "SESSION_TAKEN_OVER" || body.error === "SESSION_TAKEN_OVER"
            ? "other_device_login"
            : "session_expired";
        notifySessionExpired(reason);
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
      return { data: (await res.blob()) as T, headers: res.headers };
    }
    if (res.status === 204) {
      return { data: undefined as T, headers: res.headers };
    }

    const text = await res.text();
    try {
      return {
        data: (text ? JSON.parse(text) : undefined) as T,
        headers: res.headers,
      };
    } catch {
      throw new ApiError(
        "INVALID_RESPONSE",
        "The server returned an invalid response.",
        502,
      );
    }
  }

  private async requestPaginated<TRaw, TItem = TRaw>(
    path: string,
    page: number,
    size: number,
    mapItem?: (raw: TRaw) => TItem,
  ): Promise<PaginatedResponse<TItem>> {
    const { data, headers } = await this.requestWithMeta<TRaw[]>(path);
    const list = Array.isArray(data) ? data : [];
    const items = mapItem ? list.map(mapItem) : (list as unknown as TItem[]);
    const rawTotal = Number(headers.get("x-total-count"));
    const totalItems = Number.isFinite(rawTotal) ? rawTotal : items.length;
    const rawSize = Number(headers.get("x-page-size"));
    const effectiveSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : size;
    const rawPages = Number(headers.get("x-total-pages"));
    const totalPages = Number.isFinite(rawPages) && rawPages >= 0
      ? Math.max(1, rawPages)
      : Math.max(1, Math.ceil(totalItems / effectiveSize));
    const rawPage = Number(headers.get("x-page-number"));
    const effectivePage = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : page;
    return {
      items,
      totalItems,
      totalPages,
      page: effectivePage,
      size: effectiveSize,
    };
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

  async initiateLogin(username: string, password: string): Promise<LoginOutcome> {
    const { deviceId, deviceLabel } = getDeviceIdentity();
    const res = await this.request<any>("/auth/login", {
      method: "POST",
      body: {
        username,
        password,
        device_id: deviceId,
        device_label: deviceLabel,
      },
      ignoreSessionExpiry: true,
    });
    if (res && typeof res === "object" && res.status === "TAKEOVER_PENDING") {
      return {
        status: "TAKEOVER_PENDING",
        challenge_id: res.challenge_id ?? res.challengeId,
        challenge_secret: res.challenge_secret ?? res.challengeSecret,
        expires_at: res.expires_at ?? res.expiresAt,
        countdown_seconds: Number(res.countdown_seconds ?? res.countdownSeconds ?? 15),
        message: res.message ?? "This account is active on another device.",
      };
    }
    const user = (
      res && typeof res === "object" && "user" in res ? res.user : res
    ) as D.User;
    this.expiryNotified = false;
    this.loggingOut = false;
    return { status: "AUTHENTICATED", user };
  }

  async pollOrCompleteTakeover(
    challengeId: string,
    challengeSecret: string,
  ): Promise<TakeoverStatusResponse> {
    const res = await this.request<any>("/auth/takeover/status", {
      method: "POST",
      body: {
        challenge_id: challengeId,
        challenge_secret: challengeSecret,
      },
      ignoreSessionExpiry: true,
      skipRefresh: true,
    });
    if (res?.status === "COMPLETED" && res.user) {
      this.expiryNotified = false;
      this.loggingOut = false;
    }
    return {
      status: res?.status ?? "PENDING",
      remaining_seconds: Number(res?.remaining_seconds ?? res?.remainingSeconds ?? 0),
      expires_at: res?.expires_at ?? res?.expiresAt ?? "",
      message: res?.message ?? "",
      user: res?.user ?? null,
    };
  }

  async abortTakeover(challengeId: string, challengeSecret: string): Promise<void> {
    await this.request<void>("/auth/takeover/abort", {
      method: "POST",
      body: {
        challenge_id: challengeId,
        challenge_secret: challengeSecret,
      },
      ignoreSessionExpiry: true,
      skipRefresh: true,
    });
  }

  async getSessionStatus(): Promise<SessionStatusResponse> {
    const raw = await this.request<any>("/auth/session-status");
    const pending = raw?.takeover_pending ?? raw?.takeoverPending ?? null;
    return {
      active: Boolean(raw?.active ?? true),
      session_id: raw?.session_id ?? raw?.sessionId ?? null,
      device_id: raw?.device_id ?? raw?.deviceId ?? null,
      takeover_pending: pending
        ? {
          challenge_id: pending.challenge_id ?? pending.challengeId,
          requested_device_label:
            pending.requested_device_label ?? pending.requestedDeviceLabel ?? null,
          requested_ip: pending.requested_ip ?? pending.requestedIp ?? null,
          expires_at: pending.expires_at ?? pending.expiresAt ?? "",
          remaining_seconds: Number(
            pending.remaining_seconds ?? pending.remainingSeconds ?? 0,
          ),
        }
        : null,
    };
  }

  async cancelTakeover(challengeId: string): Promise<void> {
    await this.request<void>(`/auth/takeover/${challengeId}/cancel`, {
      method: "POST",
    });
  }

  async approveTakeover(challengeId: string): Promise<void> {
    this.loggingOut = true;
    try {
      await this.request<void>(`/auth/takeover/${challengeId}/approve`, {
        method: "POST",
        ignoreSessionExpiry: true,
        skipRefresh: true,
      });
    } catch (error) {
      this.loggingOut = false;
      throw error;
    }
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
  getCategories(params?: PaginationParams) {
    return this.request<D.Category[]>(`/categories${pageQuery(params)}`);
  }
  getCategoriesPage(params?: CategoryPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      search: params?.search?.trim() || undefined,
      status: params?.status && params.status !== "ALL" ? params.status : undefined,
    });
    return this.requestPaginated<D.Category>(`/categories${qs}`, page, size);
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

  getMenuItems(params?: { categoryId?: number; search?: string; page?: number; size?: number }) {
    const p = new URLSearchParams();
    if (params?.categoryId) p.set("categoryId", String(params.categoryId));
    if (params?.search) p.set("search", params.search);
    if (params?.page != null) p.set("page", String(params.page));
    if (params?.size != null) p.set("size", String(params.size));
    const qs = p.toString();
    return this.request<D.MenuItem[]>(`/menu-items${qs ? `?${qs}` : ""}`);
  }
  getMenuItemsPage(params?: MenuItemPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      categoryId: params?.categoryId || undefined,
      search: params?.search?.trim() || undefined,
      status: params?.status && params.status !== "ALL" ? params.status : undefined,
      dietary: params?.dietary && params.dietary !== "ALL" ? params.dietary : undefined,
    });
    return this.requestPaginated<D.MenuItem>(`/menu-items${qs}`, page, size);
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
  async listBills(range?: D.ReportDateRange, pagination?: PaginationParams) {
    const bills = await this.request<WireBillDetail[]>(`/bills${query(range, pagination)}`);
    return bills.map(mapBillDetail);
  }
  async listBillHistory(params: BillHistoryParams) {
    const qs = buildQuery({ from: params.from || undefined, to: params.to || undefined,
      search: params.search?.trim() || undefined,
      paymentMethod: params.paymentMethod && params.paymentMethod !== "ALL" ? params.paymentMethod : undefined });
    const bills = await this.request<WireBillDetail[]>(`/bills/history${qs}`);
    return bills.map(mapBillDetail);
  }
  listBillsPage(params?: BillPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      from: params?.from || undefined,
      to: params?.to || undefined,
      status: params?.status || undefined,
      search: params?.search?.trim() || undefined,
      paymentMethod: params?.paymentMethod && params.paymentMethod !== "ALL" ? params.paymentMethod : undefined,
    });
    return this.requestPaginated<WireBillDetail, D.BillDetail>(`/bills${qs}`, page, size, mapBillDetail);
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

  async getInventoryItems(params?: PaginationParams) {
    const raw = await this.request<any[]>(`/inventory/items${pageQuery(params)}`);
    return (raw ?? []).map(mapInventoryItem);
  }
  getInventoryItemsPage(params?: InventoryPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      search: params?.search?.trim() || undefined,
      status: params?.status && params.status !== "ALL" ? params.status : undefined,
      archived: params?.archived !== undefined ? params.archived : undefined,
    });
    return this.requestPaginated<any, D.InventoryItem>(`/inventory/items${qs}`, page, size, mapInventoryItem);
  }
  async getInventorySummaryValuation(): Promise<D.InventoryValuationSummary> {
    const raw = await this.request<any>("/inventory/summary");
    return {
      total_active_items: Number(raw?.total_active_items ?? raw?.totalActiveItems ?? 0) || 0,
      healthy_count: Number(raw?.healthy_count ?? raw?.healthyCount ?? 0) || 0,
      low_stock_count: Number(raw?.low_stock_count ?? raw?.lowStockCount ?? 0) || 0,
      critical_count: Number(raw?.critical_count ?? raw?.criticalCount ?? 0) || 0,
      total_stock_value: Number(raw?.total_stock_value ?? raw?.totalStockValue ?? 0) || 0,
    };
  }
  async createInventoryItem(input: InventoryInput) {
    const raw = await this.request<any>("/inventory/items", {
      method: "POST",
      body: input,
    });
    return mapInventoryItem(raw);
  }
  async updateInventoryItem(
    id: number,
    input: Partial<InventoryInput>,
  ) {
    const raw = await this.request<any>(`/inventory/items/${id}`, {
      method: "PATCH",
      body: input,
    });
    return mapInventoryItem(raw);
  }
  async getPurchases(params?: PaginationParams): Promise<(D.StockPurchase & { lines: D.StockPurchaseLine[] })[]> {
    const raw = await this.request<any[]>(`/inventory/purchases${pageQuery(params)}`);
    return (raw ?? []).map(mapPurchase);
  }
  getPurchasesPage(params?: PurchasePageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      from: params?.from || undefined,
      to: params?.to || undefined,
      search: params?.search?.trim() || undefined,
    });
    return this.requestPaginated<any, D.StockPurchase & { lines: D.StockPurchaseLine[] }>(`/inventory/purchases${qs}`, page, size, mapPurchase);
  }
  async createPurchase(input: PurchaseInput) {
    const raw = await this.request<any>("/inventory/purchases", {
      method: "POST",
      body: input,
    });
    return mapPurchase(raw);
  }
  async updatePurchase(id: number, input: PurchaseInput) {
    const raw = await this.request<any>(`/inventory/purchases/${id}`, {
      method: "PUT",
      body: input,
    });
    return mapPurchase(raw);
  }
  async getDailyEntries(params?: PaginationParams): Promise<D.StockDailyEntry[]> {
    const raw = await this.request<any[]>(`/inventory/daily-entries${pageQuery(params)}`);
    return (raw ?? []).map(mapDailyEntry);
  }
  getDailyEntriesPage(params?: DailyEntryPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      from: params?.from || undefined,
      to: params?.to || undefined,
      itemId: params?.itemId || undefined,
    });
    return this.requestPaginated<any, D.StockDailyEntry>(`/inventory/daily-entries${qs}`, page, size, mapDailyEntry);
  }
  async createDailyEntry(input: DailyEntryInput) {
    const raw = await this.request<any>("/inventory/daily-entries", {
      method: "POST",
      body: input,
      headers: input.request_key
        ? { "Idempotency-Key": input.request_key }
        : undefined,
    });
    return mapDailyEntry(raw);
  }
  async updateDailyEntry(id: number, input: DailyEntryInput) {
    const raw = await this.request<any>(`/inventory/daily-entries/${id}`, {
      method: "PUT",
      body: input,
    });
    return mapDailyEntry(raw);
  }
  async getStockMovements(params?: PaginationParams): Promise<D.StockMovement[]> {
    const raw = await this.request<any[]>(`/inventory/movements${pageQuery(params)}`);
    return (raw ?? []).map(mapStockMovement);
  }
  getStockMovementsPage(params?: StockMovementPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      from: params?.from || undefined,
      to: params?.to || undefined,
      itemId: params?.itemId || undefined,
      type: params?.type && params.type !== "ALL" ? params.type : undefined,
    });
    return this.requestPaginated<any, D.StockMovement>(`/inventory/movements${qs}`, page, size, mapStockMovement);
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
  async getSalesLedger(range: D.ReportDateRange): Promise<D.SalesLedgerRow[]> {
    const raw = await this.request<any[]>(`/reports/sales${query(range)}`);
    return (raw ?? []).map((row) => {
      const bill = row.bill
        ? {
          ...row.bill,
          created_at: normalizeBillTimestamp(row.bill.created_at),
          held_at: normalizeBillTimestamp(row.bill.held_at),
          paid_at: normalizeBillTimestamp(row.bill.paid_at),
          cancelled_at: normalizeBillTimestamp(row.bill.cancelled_at),
          updated_at: normalizeBillTimestamp(row.bill.updated_at),
          cashier_name:
            row.bill.cashier_name ??
            row.bill.cashierName ??
            row.cashier ??
            "System",
        }
        : row.bill;
      const cashier = row.cashier || bill?.cashier_name || "System";
      return {
        ...row,
        bill,
        cashier,
      };
    });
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
      unit_quantity: Number(row.unit_quantity ?? row.unitQuantity ?? 1) || 1,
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
      unit_quantity: Number(row.unit_quantity ?? row.unitQuantity ?? 1) || 1,
      used_qty: Number(row.used_qty ?? row.usedQty ?? 0) || 0,
      used_cost: Number(row.used_cost ?? row.usedCost ?? 0) || 0,
      waste_qty: Number(row.waste_qty ?? row.wasteQty ?? 0) || 0,
      waste_cost: Number(row.waste_cost ?? row.wasteCost ?? 0) || 0,
      waste_ratio_percent: row.waste_ratio_percent != null ? Number(row.waste_ratio_percent) : row.wasteRatioPercent != null ? Number(row.wasteRatioPercent) : null,
    }));
  }
  async getOperatingExpenses(range: D.ReportDateRange, pagination?: PaginationParams): Promise<D.OperatingExpense[]> {
    const raw = await this.request<any[]>(`/operating-expenses${query(range, pagination)}`);
    return (raw ?? []).map(mapOperatingExpense);
  }
  getOperatingExpensesPage(range: D.ReportDateRange, pagination?: PaginationParams) {
    const page = pagination?.page ?? 1;
    const size = pagination?.size ?? 12;
    return this.requestPaginated<any, D.OperatingExpense>(
      `/operating-expenses${query(range, { page, size })}`,
      page,
      size,
      mapOperatingExpense,
    );
  }
  async createOperatingExpense(input: ExpenseInput): Promise<D.OperatingExpense> {
    const raw = await this.request<any>("/operating-expenses", {
      method: "POST",
      body: input,
    });
    return mapOperatingExpense(raw);
  }
  async updateOperatingExpense(id: number, input: ExpenseInput): Promise<D.OperatingExpense> {
    const raw = await this.request<any>(`/operating-expenses/${id}`, {
      method: "PUT",
      body: input,
    });
    return mapOperatingExpense(raw);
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
  getAuditLogs(params?: PaginationParams) {
    return this.request<D.AuditLog[]>(`/admin/audit-logs${pageQuery(params)}`);
  }
  getAuditLogsPage(params?: AuditLogPageParams) {
    const page = params?.page ?? 1;
    const size = params?.size ?? 12;
    const qs = buildQuery({
      page,
      size,
      entity: params?.entity && params.entity !== "ALL" ? params.entity : undefined,
      search: params?.search?.trim() || undefined,
      date: params?.date || undefined,
    });
    return this.requestPaginated<D.AuditLog>(`/admin/audit-logs${qs}`, page, size);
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
