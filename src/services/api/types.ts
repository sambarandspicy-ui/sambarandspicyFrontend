import type * as D from "@/types/domain";
export type CategoryInput = Omit<D.Category, "id" | "created_at" | "updated_at">;
export type MenuItemInput = Omit<D.MenuItem, "id" | "created_at" | "updated_at">;
export type InventoryInput = Omit<D.InventoryItem, "id" | "created_at" | "updated_at">;
export type BillLineInput = { menu_item_id: number; portion?: D.PortionSize; quantity: number; line_discount_amount?: number; expected_unit_price?: number };
export type BillInput = { items: BillLineInput[]; hold_label?: string | null; note?: string | null; bill_id?: number };
export type CheckoutInput = BillInput & {
  checkout_key: string;
  payment_method: D.PaymentMethod;
  tendered_amount: number;
  reference_number?: string | null;
  round_off?: boolean;
  clientBillId?: string;
  clientBillNumber?: string;
  clientCreatedAt?: string;
};
export type PurchaseInput = {
  business_date: string;
  purchase_reference?: string | null;
  supplier_name?: string | null;
  notes?: string | null;
  total_amount?: number;
  lines: {
    inventory_item_id: number;
    quantity: number;
    unit_quantity?: number;
    unit_cost: number;
    line_total?: number;
  }[];
};
export type DailyEntryInput = { business_date: string; inventory_item_id: number; used_qty: number; wasted_qty: number; notes?: string | null; request_key?: string | null };
export type AdjustmentInput = { business_date: string; inventory_item_id: number; movement_type: "ADJUSTMENT_IN" | "ADJUSTMENT_OUT"; quantity: number; notes: string };
export type ExpenseInput = Pick<D.OperatingExpense, "business_date" | "expense_category" | "description" | "amount">;
export type PaginationParams = { page?: number; size?: number };
export type PaginatedResponse<T> = {
  items: T[];
  totalItems: number;
  totalPages: number;
  page: number;
  size: number;
};
export type CategoryPageParams = PaginationParams & { search?: string; status?: string };
export type MenuItemPageParams = PaginationParams & { categoryId?: number; search?: string; status?: string; dietary?: string };
export type BillPageParams = PaginationParams & { from?: string | null; to?: string | null; status?: string; search?: string; paymentMethod?: string };
export type BillHistoryParams = Pick<BillPageParams, "from" | "to" | "search" | "paymentMethod">;
export type InventoryPageParams = PaginationParams & { search?: string; status?: string; archived?: boolean };
export type PurchasePageParams = PaginationParams & { from?: string; to?: string; search?: string };
export type DailyEntryPageParams = PaginationParams & { from?: string; to?: string; itemId?: number };
export type StockMovementPageParams = PaginationParams & { from?: string; to?: string; itemId?: number; type?: string };
export type AuditLogPageParams = PaginationParams & { entity?: string; search?: string; date?: string };
export type LoginTakeoverPending = {
  status: "TAKEOVER_PENDING";
  challenge_id: string;
  challenge_secret: string;
  expires_at: string;
  countdown_seconds: number;
  message: string;
};
export type LoginOutcome =
  | { status: "AUTHENTICATED"; user: D.User }
  | LoginTakeoverPending;
export type TakeoverStatusResponse = {
  status: "PENDING" | "CANCELLED" | "APPROVED" | "COMPLETED" | "ABORTED";
  remaining_seconds: number;
  expires_at: string;
  message: string;
  user?: D.User | null;
};
export type SessionStatusResponse = {
  active: boolean;
  session_id: string | null;
  device_id: string | null;
  takeover_pending: {
    challenge_id: string;
    requested_device_label: string | null;
    requested_ip: string | null;
    expires_at: string;
    remaining_seconds: number;
  } | null;
};
export interface PosApiClient {
 getPublicMenu(): Promise<D.PublicMenu>;
 login(username: string, password: string): Promise<D.User>;
 initiateLogin(username: string, password: string): Promise<LoginOutcome>;
 pollOrCompleteTakeover(challengeId: string, challengeSecret: string): Promise<TakeoverStatusResponse>;
 abortTakeover(challengeId: string, challengeSecret: string): Promise<void>;
 getSessionStatus(): Promise<SessionStatusResponse>;
 cancelTakeover(challengeId: string): Promise<void>;
 approveTakeover(challengeId: string): Promise<void>;
 logout(): Promise<void>; getMe(): Promise<D.User | null>;
 getCategories(params?: PaginationParams): Promise<D.Category[]>; getCategoriesPage(params?: CategoryPageParams): Promise<PaginatedResponse<D.Category>>; createCategory(input: CategoryInput): Promise<D.Category>; updateCategory(id: number, input: Partial<CategoryInput>): Promise<D.Category>; deleteCategory(id: number): Promise<void>; uploadCategoryImage(id: number, file: File): Promise<{ image_path: string }>;
 getMenuItems(params?: { categoryId?: number; search?: string; page?: number; size?: number }): Promise<D.MenuItem[]>; getMenuItemsPage(params?: MenuItemPageParams): Promise<PaginatedResponse<D.MenuItem>>; getMenuItemById(id: number): Promise<D.MenuItem>; getMenuItemsByCategory(categoryId: number): Promise<D.MenuItem[]>; searchMenuItems(query: string): Promise<D.MenuItem[]>; createMenuItem(input: MenuItemInput): Promise<D.MenuItem>; updateMenuItem(id: number, input: Partial<MenuItemInput>): Promise<D.MenuItem>; deleteMenuItem(id: number): Promise<void>; uploadMenuItemImage(id: number, file: File): Promise<{ image_path: string }>;
 getBillingCapabilities(): Promise<{ round_off: boolean }>; holdBill(input: BillInput): Promise<D.BillDetail>; getHeldBills(): Promise<D.BillDetail[]>; getBillById(id: number): Promise<D.BillDetail>; listBills(range?: D.ReportDateRange, pagination?: PaginationParams): Promise<D.BillDetail[]>; listBillHistory(params: BillHistoryParams): Promise<D.BillDetail[]>; listBillsPage(params?: BillPageParams): Promise<PaginatedResponse<D.BillDetail>>; cancelBill(id: number, reason: string): Promise<D.BillDetail>; cancelHeldBill(id: number, reason: string): Promise<D.BillDetail>; deleteBill(id: number): Promise<void>; checkoutBill(input: CheckoutInput): Promise<D.BillDetail>; logBillReprint(id: number): Promise<void>;
 getInventoryItems(params?: PaginationParams): Promise<D.InventoryItem[]>; getInventoryItemsPage(params?: InventoryPageParams): Promise<PaginatedResponse<D.InventoryItem>>; getInventorySummaryValuation(): Promise<D.InventoryValuationSummary>; createInventoryItem(input: InventoryInput): Promise<D.InventoryItem>; updateInventoryItem(id: number, input: Partial<InventoryInput>): Promise<D.InventoryItem>;
 getPurchases(params?: PaginationParams): Promise<(D.StockPurchase & { lines: D.StockPurchaseLine[] })[]>; getPurchasesPage(params?: PurchasePageParams): Promise<PaginatedResponse<D.StockPurchase & { lines: D.StockPurchaseLine[] }>>; createPurchase(input: PurchaseInput): Promise<D.StockPurchase>; updatePurchase(id: number, input: PurchaseInput): Promise<D.StockPurchase & { lines: D.StockPurchaseLine[] }>; getDailyEntries(params?: PaginationParams): Promise<D.StockDailyEntry[]>; getDailyEntriesPage(params?: DailyEntryPageParams): Promise<PaginatedResponse<D.StockDailyEntry>>; createDailyEntry(input: DailyEntryInput): Promise<D.StockDailyEntry>; updateDailyEntry(id: number, input: DailyEntryInput): Promise<D.StockDailyEntry>; getStockMovements(params?: PaginationParams): Promise<D.StockMovement[]>; getStockMovementsPage(params?: StockMovementPageParams): Promise<PaginatedResponse<D.StockMovement>>; createStockAdjustment(input: AdjustmentInput): Promise<D.StockMovement>;
 getFinancialSummary(range: D.ReportDateRange): Promise<D.FinancialSummaryReport & { trend: D.SalesTrendPoint[] }>; getSalesLedger(range: D.ReportDateRange): Promise<D.SalesLedgerRow[]>; getMenuItemSales(range: D.ReportDateRange): Promise<D.MenuItemSalesRow[]>; getInventorySummary(range: D.ReportDateRange): Promise<D.InventorySummaryRow[]>; getWasteAnalysis(range: D.ReportDateRange): Promise<D.WasteAnalysisRow[]>; getOperatingExpenses(range: D.ReportDateRange, pagination?: PaginationParams): Promise<D.OperatingExpense[]>; getOperatingExpensesPage(range: D.ReportDateRange, pagination?: PaginationParams): Promise<PaginatedResponse<D.OperatingExpense>>; createOperatingExpense(input: ExpenseInput): Promise<D.OperatingExpense>; updateOperatingExpense(id: number, input: ExpenseInput): Promise<D.OperatingExpense>;
 getStoreSettings(): Promise<D.StoreSettings>; updateStoreSettings(input: Partial<Pick<D.StoreSettings,"store_name" | "address" | "phone" | "receipt_footer">>): Promise<D.StoreSettings>; getUsers(): Promise<D.User[]>; updateUser(id: number, input: Partial<Pick<D.User,"username" | "full_name" | "is_active">>): Promise<D.User>; resetUserPassword(id: number, password: string): Promise<void>; getNotifications(): Promise<D.Notification[]>; markNotificationRead(id: number): Promise<D.Notification>; getAuditLogs(params?: PaginationParams): Promise<D.AuditLog[]>; getAuditLogsPage(params?: AuditLogPageParams): Promise<PaginatedResponse<D.AuditLog>>;
}
