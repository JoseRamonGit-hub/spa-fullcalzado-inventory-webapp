import type { Database, Tables, TablesInsert, TablesUpdate } from "./supabase";

// ── Row types (read from DB) ────────────────────────────────
export type User = Tables<"users">;
export type Business = Tables<"businesses">;
export type UserBusinessAccess = Tables<"user_business_access">;
export type Product = Tables<"products">;
export type InventoryProduct = Product & {
  stagnantSince: string | null;
  stagnantDays: number | null;
};
export type Transaction = Tables<"transactions">;
export type InventoryMovement = Tables<"inventory_movements">;
export type CashClose = Tables<"cash_closes">;
export type ExchangeRate = Tables<"exchange_rates">;
export type AppSettings = Tables<"app_settings">;
export type Return = Tables<"returns">;
export type ReturnItem = Tables<"return_items">;
export type Sale = Tables<"sales">;
export type CasheaOrder = Tables<"cashea_orders">;
export type CasheaDeposit = Tables<"cashea_deposits">;
export type CasheaOrderDetail = CasheaOrder & {
  activity?: {
    adjustments: Pick<Tables<"cashea_order_adjustments">, "id" | "created_at" | "note">[];
    depositReversals: (Pick<Tables<"cashea_order_deposit_reversals">, "deposit_id" | "collected_at"> & {
      deposit: Pick<CasheaDeposit, "reverted_at" | "revert_note"> | null;
    })[];
  };
};
export type CasheaCashCloseOrder = CasheaOrder & {
  sale: {
    transactions: Pick<Transaction, "quantity" | "total_usd" | "total_ves">[];
  } | null;
};
export type CasheaOrderStatus = Database["public"]["Enums"]["cashea_order_status"];
export type CasheaVoidReason = Database["public"]["Enums"]["cashea_void_reason"];
export type CasheaCollectionStatus = Database["public"]["Functions"]["get_cashea_collection_status"]["Returns"][number];
export type CasheaReceivableSummary = Omit<
  Database["public"]["Functions"]["get_cashea_receivable_summary"]["Returns"][number],
  "oldest_sale_date"
> & {
  oldest_sale_date: string | null;
};

export type CalendarDateRange = {
  from?: string;
  to?: string;
};

export type CasheaOrdersFilter = CalendarDateRange & {
  status: CasheaOrderStatus | null;
};

type DashboardDailyMetricsRow = Database["public"]["Functions"]["get_dashboard_daily_metrics"]["Returns"][number];

export type DashboardDailyMetrics = Omit<
  DashboardDailyMetricsRow,
  "exchange_rate" | "exchange_rate_source" | "exchange_rate_updated_at"
> & {
  exchange_rate: number | null;
  exchange_rate_source: DashboardDailyMetricsRow["exchange_rate_source"] | null;
  exchange_rate_updated_at: string | null;
};

export type DashboardSalesPeriodPreset = "today" | "week" | "month" | "custom";

export type DashboardSalesPeriodRequest =
  | { preset: Exclude<DashboardSalesPeriodPreset, "custom"> }
  | { preset: "custom"; startDate: string; endDate: string };

export type DashboardSalesPeriodBucket = {
  index: number;
  label: string;
  startDate: string;
  endDate: string;
  isAvailable: boolean;
  totalUsd: number;
  comparisonStartDate: string;
  comparisonEndDate: string;
  comparisonTotalUsd: number;
};

export type DashboardSalesPeriod = {
  preset: DashboardSalesPeriodPreset;
  currentStart: string;
  currentEnd: string;
  comparisonStart: string;
  comparisonEnd: string;
  totalUsd: number;
  previousTotalUsd: number;
  operations: number;
  previousOperations: number;
  averageTicketUsd: number;
  previousAverageTicketUsd: number;
  buckets: DashboardSalesPeriodBucket[];
};

export type DashboardTopProductsRankMode = "units" | "gross_usd";

export type DashboardTopProduct = {
  rank: number;
  productId: string;
  code: string;
  description: string;
  units: number;
  grossUsd: number;
  participationPercentage: number;
};

export type ProductStockAlertType = "low_stock" | "stagnant";

export type DashboardProductStockAlert = {
  type: ProductStockAlertType;
  rank: number;
  productId: string;
  code: string;
  description: string;
  stock: number;
  active: boolean;
  stagnantSince: string | null;
  stagnantDays: number | null;
};

// ── Insert types (write to DB — omits auto-generated fields) ─
export type ProductInsert = TablesInsert<"products">;
export type TransactionInsert = TablesInsert<"transactions">;
export type InventoryMovementInsert = TablesInsert<"inventory_movements">;
export type CashCloseInsert = TablesInsert<"cash_closes">;
export type ExchangeRateInsert = TablesInsert<"exchange_rates">;
export type ReturnInsert = TablesInsert<"returns">;
export type ReturnItemInsert = TablesInsert<"return_items">;
export type SaleInsert = TablesInsert<"sales">;

export type ProductCreateInput = Omit<ProductInsert, "business_id">;
export type TransactionCreateInput = Omit<TransactionInsert, "business_id">;
export type InventoryMovementCreateInput = Omit<InventoryMovementInsert, "business_id">;
export type ExchangeRateCreateInput = Omit<ExchangeRateInsert, "business_id">;

// ── Update types (partial write to DB) ──────────────────────
export type ProductUpdate = TablesUpdate<"products">;
export type TransactionUpdate = TablesUpdate<"transactions">;
export type InventoryMovementUpdate = TablesUpdate<"inventory_movements">;
export type ExchangeRateUpdate = TablesUpdate<"exchange_rates">;

// ── Extended types with joined relations ────────────────────
export type CashCloseWithRelations = CashClose & {
  users: Pick<User, "fullname">;
  cash_close_previous_versions?: {
    id: number;
    closed_at: string | null;
    users: Pick<User, "fullname"> | null;
  }[];
};

export type CashCloseSummary = {
  billedOperations: number;
  units: number;
  totalUsd: number;
  totalVes: number;
  returnsCount: number;
  returnsCreditUsd: number;
  returnsCreditVes: number;
  /** Total producido: facturado menos devoluciones y Por cobrar Cashea, más Cashea anulado por devolución. */
  netUsd: number;
  netVes: number;
  casheaReceivableUsd: number;
  casheaReceivableVes: number;
  casheaVoidedReturnUsd: number;
  casheaVoidedReturnVes: number;
};

/** Día anterior a hoy con al menos una Operación facturada y sin Cierre de Caja. */
export type UnclosedCashCloseDay = {
  date: string;
  summary: CashCloseSummary;
};

export type TransactionWithRelations = Transaction & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
  /** Venta del Renglón con sus Órdenes Cashea; `null` en Renglones sin Venta (históricos o de un Cambio). */
  sales: { cashea_orders: Pick<CasheaOrder, "id" | "order_number" | "status">[] } | null;
};

export type InventoryMovementWithRelations = InventoryMovement & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
};

export type ProductDetail = {
  product: Product;
  lastActivity: InventoryMovement | null;
  /** Latest sale (commercial exit that is not part of an exchange). */
  lastSale: InventoryMovement | null;
  stagnantSince: string | null;
  stagnantDays: number | null;
};

export type ProductHistoryEvent = InventoryMovement & {
  user_fullname: string;
};

export type ProductHistoryRange = {
  startDate?: string;
  endDate?: string;
  showAll: boolean;
};

// ── Return types with joined relations ──────────────────────
export type ReturnItemWithProduct = ReturnItem & {
  products: Pick<Product, "code" | "description">;
};

export type ReturnTransactionWithProduct = Transaction & {
  products: Pick<Product, "code" | "description">;
};

export type ReturnWithRelations = Return & {
  users: Pick<User, "fullname">;
  return_items: ReturnItemWithProduct[];
  transactions: ReturnTransactionWithProduct[];
};

// ── Product maintenance RPC payload types ────────────────────
export type UpdateProductCatalogPayload = {
  p_product_id: string;
  p_code: string;
  p_description: string;
  p_price_usd: number;
};

export type AdjustProductStockPayload = {
  p_product_id: string;
  p_expected_stock: number;
  p_new_stock: number;
  p_reason: string;
};

// ── Return RPC payload types ────────────────────────────────
export type PricedProductLineInput = {
  product_id: string;
  quantity: number;
  price_usd: number;
  price_ves: number;
};

export type ProcessReturnPayload = {
  p_type: "exchange" | "refund";
  p_returned_items: PricedProductLineInput[];
  p_new_items?: PricedProductLineInput[] | null;
  p_exchange_rate: number;
  p_notes?: string;
};

/** Los datos de una Orden Cashea, tal como los recibe la RPC. */
export type CasheaOrderInput = {
  coupon_usd?: number;
  initial_coupon_usd?: number;
  order_number: string;
  invoice_number: string;
  total_usd: number;
  paid_today_usd: number;
  financed_usd: number;
};

export type CasheaOrderVoid = {
  orderId: string;
  reason: CasheaVoidReason;
  note: string;
};

export type CasheaDepositInput = {
  orderIds: string[];
  receivedVes: number;
  depositDate: string;
  appliedRate: number | null;
  reference: string | null;
};

export type CasheaDepositReversal = {
  depositId: string;
  note: string;
};

export type CasheaDepositWithOrders = CasheaDeposit & {
  cashea_orders: Pick<CasheaOrder, "order_number">[];
};

export type CasheaOrderAdjustment = {
  orderId: string;
  order: CasheaOrderInput;
  note: string;
};

export type CasheaSettings = {
  serviceFeePct: number;
  advanceFeePct: number;
  ivaPct: number;
  islrPct: number;
};

export type CasheaSettingsUpdate = CasheaSettings & {
  applyToPending: boolean;
};

export type ProcessSalePayload = {
  p_items: PricedProductLineInput[];
  p_exchange_rate: number;
  /** Presente solo en una Venta Cashea. */
  p_cashea?: CasheaOrderInput;
};

export type UserRole = User["role"];

export type ManagedUser = User & {
  business_ids: string[];
};

export type CreateUserInput = {
  email: string;
  password: string;
  fullname: string;
  role: UserRole;
  business_ids: string[];
  default_business_id: string;
};

export type UpdateUserInput = {
  id: string;
  fullname: string;
  role: UserRole;
  is_active: boolean;
  business_ids: string[];
  default_business_id: string;
};
