import type { Database, Tables, TablesInsert, TablesUpdate } from "./supabase";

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
export type CasheaDepositAudit = Partial<
  Pick<Tables<"cashea_deposits">, "original_net_usd" | "expected_net_usd" | "report_adjustments" | "adjustment_note">
> & {
  operator?: Pick<Tables<"users">, "fullname"> | null;
};
export type CasheaOrder = Tables<"cashea_orders"> & {
  deposit?:
    | (CasheaDepositAudit & {
        orders?: { count: number }[];
        report_business_id: string | null;
        report_business: Pick<Business, "name"> | null;
      })
    | null;
};
export type CasheaDeposit = Tables<"cashea_deposits">;
export type CasheaOrderDetail = CasheaOrder & {
  activity?: {
    adjustments: Pick<Tables<"cashea_order_adjustments">, "id" | "created_at" | "note">[];
    depositReversals: (Pick<Tables<"cashea_order_deposit_reversals">, "deposit_id" | "collected_at"> & {
      deposit: (CasheaDepositAudit & Pick<CasheaDeposit, "reverted_at" | "revert_note">) | null;
    })[];
  };
};
export type CasheaCashCloseOrder = CasheaOrder & {
  sale: {
    transactions: Pick<Transaction, "quantity" | "total_usd" | "total_ves">[];
  } | null;
};
export type CasheaOrderStatus = Database["public"]["Enums"]["cashea_order_status"];
export type CasheaStatusFilter = CasheaOrderStatus | "all";
export type CasheaOrderStatusCounts = Record<CasheaStatusFilter, number>;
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

export type ProductUpdate = TablesUpdate<"products">;
export type TransactionUpdate = TablesUpdate<"transactions">;
export type InventoryMovementUpdate = TablesUpdate<"inventory_movements">;
export type ExchangeRateUpdate = TablesUpdate<"exchange_rates">;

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
  netUsd: number;
  netVes: number;
  casheaReceivableUsd: number;
  casheaReceivableVes: number;
  casheaVoidedReturnUsd: number;
  casheaVoidedReturnVes: number;
};

export type SalesSummaryMetrics = {
  salesCount: number;
  netUsd: number;
  netVes: number;
};

export type UnclosedCashCloseDay = {
  date: string;
  summary: CashCloseSummary;
};

export type TransactionWithRelations = Transaction & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
  sales: { cashea_orders: Pick<CasheaOrder, "id" | "order_number" | "status" | "void_reason">[] } | null;
};

export type InventoryMovementWithRelations = InventoryMovement & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
};

export type ProductDetail = {
  product: Product;
  lastActivity: InventoryMovement | null;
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

export type ReturnItemWithProduct = ReturnItem & {
  products: Pick<Product, "code" | "description">;
};

export type ReturnTransactionWithProduct = Transaction & {
  products: Pick<Product, "code" | "description">;
};

type ReturnCasheaOrder = Pick<
  CasheaOrder,
  "id" | "order_number" | "paid_today_usd" | "financed_usd" | "initial_coupon_usd" | "total_usd" | "void_exchange_rate"
>;

type ReturnReplacementSale = Pick<Tables<"sales">, "id" | "date"> & {
  total_usd: number;
  total_ves: number;
  cashea_order:
    | (Pick<CasheaOrder, "id" | "order_number" | "exchange_rate"> & {
        original_paid_today_usd: number;
      })
    | null;
};

export type ReturnWithRelations = Return & {
  users: Pick<User, "fullname">;
  return_items: ReturnItemWithProduct[];
  transactions: ReturnTransactionWithProduct[];
  origin_cashea_order: ReturnCasheaOrder | null;
  replacement_sale: ReturnReplacementSale | null;
};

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
  p_origin_sale_id?: string;
  p_pending_cashea_order_id?: string;
};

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

export type CasheaAdjustmentKey =
  | "iva_withheld"
  | "prior_cancellations"
  | "service_refund"
  | "bank_errors"
  | "coupon_reversal";
export type CasheaAdjustments = Partial<Record<CasheaAdjustmentKey, number>>;

export type CasheaDepositBusinessEntry = {
  originalNetUsd?: number;
  adjustments?: CasheaAdjustments;
  businessId: string;
  orderIds: string[];
  receivedVes: number;
};

export type CasheaDepositsAcrossBusinessesInput = {
  adjustments?: CasheaAdjustments;
  adjustmentNote?: string;
  reportBusinessId: string;
  entries: CasheaDepositBusinessEntry[];
  totalReceivedVes: number;
  depositDate: string;
  appliedRate: number | null;
  reference: string | null;
};

export type CasheaDepositAcrossBusinessesResult = {
  business_id: string;
  deposit_id: string;
};

export type CasheaReconciliationOrdersFilter = {
  orderNumbers: readonly string[];
  from: string;
  to: string;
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

export type CasheaReturnMode = "full_refund" | "replace_cash" | "replace_cashea";

export type CasheaReturnedItemInput = {
  product_id: string;
  quantity: number;
};

export type ProcessCasheaReturnPayload = {
  orderId: string;
  mode: CasheaReturnMode;
  returnedItems: CasheaReturnedItemInput[];
  exchangeRate: number;
  note: string;
  newItems?: PricedProductLineInput[] | null;
  newCashea?: CasheaOrderInput | null;
  useOrderTotalCredit?: boolean;
};

export type ProcessCasheaReturnResult = {
  return_id: string;
  replacement_sale_id: string | null;
  credit_usd: number;
  credit_ves: number;
  voided_receivable_usd: number;
  voided_receivable_ves: number;
  cash_delta_usd: number;
  cash_delta_ves: number;
};

export type LinkedSaleReturnSummary = Pick<Return, "id" | "type" | "date" | "credit_usd">;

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
  p_cashea?: CasheaOrderInput;
};

export type UserRole = User["role"];
export type Permission = Database["public"]["Enums"]["app_permission"];
export type SessionUser = User & { permissions: Permission[]; businessIds: string[] };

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
