import type { Business, CalendarDateRange } from "./core";
import type { PricedProductLineInput, Transaction } from "./sales";
import type { Database, Tables } from "./supabase";

export type CasheaDepositAudit = Partial<
  Pick<Tables<"cashea_deposits">, "original_net_usd" | "expected_net_usd" | "report_adjustments" | "adjustment_note">
> & {
  operator?: Pick<Tables<"users">, "fullname"> | null;
};

export type CasheaOrder = Tables<"cashea_orders"> & {
  receivable_usd?: number;
  sale_total_usd?: number | null;
  discrepancy_usd?: number | null;
  has_pending_discrepancy?: boolean;
  has_adjustments?: boolean;
  deposit?:
    | (CasheaDepositAudit & {
        orders_count?: number;
        report_business_id: string | null;
        report_business: Pick<Business, "name"> | null;
      })
    | null;
};

export type CasheaDeposit = Tables<"cashea_deposits">;

export type CasheaOrderAdjustmentAudit = Pick<
  Tables<"cashea_order_adjustments">,
  | "id"
  | "created_at"
  | "note"
  | "previous_order_number"
  | "new_order_number"
  | "previous_invoice_number"
  | "new_invoice_number"
  | "previous_total_usd"
  | "new_total_usd"
  | "previous_paid_today_usd"
  | "new_paid_today_usd"
  | "previous_financed_usd"
  | "new_financed_usd"
  | "previous_coupon_usd"
  | "new_coupon_usd"
  | "previous_initial_coupon_usd"
  | "new_initial_coupon_usd"
> & {
  created_by?: string | null;
  operator?: Pick<Tables<"users">, "fullname"> | null;
};

export type CasheaOrderDetail = CasheaOrder & {
  void_operator?: Pick<Tables<"users">, "fullname"> | null;
  activity?: {
    adjustments: CasheaOrderAdjustmentAudit[];
    depositReversals: (Pick<Tables<"cashea_order_deposit_reversals">, "deposit_id" | "collected_at"> & {
      deposit: (CasheaDepositAudit & Pick<CasheaDeposit, "reverted_at" | "revert_note">) | null;
    })[];
  };
};

export type CasheaCashCloseOrder = CasheaOrder & {
  paid_today_ves?: number;
  receivable_ves?: number;
  sale_total_ves?: number | null;
  preserves_sale_billed_total?: boolean;
  sale: {
    transactions: Pick<Transaction, "quantity" | "total_usd" | "total_ves">[];
  } | null;
};

export type CasheaOrderStatus = Database["public"]["Enums"]["cashea_order_status"];
export type CasheaStatusFilter = CasheaOrderStatus | "all";
export type CasheaOrderStatusCounts = Record<CasheaStatusFilter, number>;
export type CasheaVoidReason = Database["public"]["Enums"]["cashea_void_reason"];
export type CasheaCollectionStatus = Database["api"]["Functions"]["get_cashea_collection_status"]["Returns"][number];

export type CasheaReceivableSummary = Omit<
  Database["api"]["Functions"]["get_cashea_receivable_summary"]["Returns"][number],
  "oldest_sale_date"
> & {
  oldest_sale_date: string | null;
};

export type CasheaOrdersFilter = CalendarDateRange & {
  status: CasheaOrderStatus | null;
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

export type AttachCasheaOrderPayload = {
  requestId: string;
  saleId: string;
  order: CasheaOrderInput;
};

export type AttachedCasheaOrderReceipt = {
  id: string;
  business_id: string;
  sale_id: string;
  sale_date: string;
  exchange_rate: number;
  order_number: string;
  invoice_number: string;
  total_usd: number;
  paid_today_usd: number;
  financed_usd: number;
  coupon_usd: number;
  initial_coupon_usd: number;
  receivable_usd: number;
  service_fee_pct: number;
  advance_fee_pct: number;
  iva_pct: number | null;
  islr_pct: number | null;
  advance_discount_usd: number;
  expected_net_usd: number;
  status: CasheaOrderStatus;
  created_by: string;
  created_at: string;
  attached_at: string;
  sale_total_usd: number | null;
  discrepancy_usd: number | null;
  has_pending_discrepancy: boolean;
};

export type CasheaOrderVoid = {
  requestId: string;
  orderId: string;
  reason: CasheaVoidReason;
  note: string;
};

export type VoidedCasheaOrderReceipt = {
  id: string;
  business_id: string;
  sale_id: string | null;
  sale_date: string;
  order_number: string;
  invoice_number: string;
  total_usd: number;
  paid_today_usd: number;
  financed_usd: number;
  coupon_usd: number;
  initial_coupon_usd: number;
  receivable_usd: number;
  status: CasheaOrderStatus;
  voided_at: string;
  voided_by: string;
  void_reason: CasheaVoidReason;
  void_note: string;
  void_exchange_rate: number | null;
  can_reattach: boolean;
};

export type CasheaDepositInput = {
  orderIds: string[];
  receivedVes: number;
  depositDate: string;
  appliedRate: number | null;
  reference: string | null;
};

export type RegisterCasheaDepositPayload = CasheaDepositInput & {
  requestId: string;
  expectedOriginalNetUsd: number;
};

export type CasheaAdjustmentKey =
  | "iva_withheld"
  | "prior_cancellations"
  | "service_refund"
  | "bank_errors"
  | "coupon_reversal";
export type CasheaAdjustments = Partial<Record<CasheaAdjustmentKey, number>>;

export type CasheaDepositBusinessEntry = {
  originalNetUsd: number;
  adjustments?: CasheaAdjustments;
  businessId: string;
  orderIds: string[];
  receivedVes: number;
};

export type CasheaDepositsAcrossBusinessesInput = {
  requestId: string;
  adjustments?: CasheaAdjustments;
  adjustmentNote?: string;
  reportBusinessId: string;
  entries: CasheaDepositBusinessEntry[];
  totalReceivedVes: number;
  depositDate: string;
  appliedRate: number | null;
  reference: string | null;
};

export type CasheaDepositReceipt = {
  deposit_id: string;
  business_id: string;
  deposit_date: string;
  received_ves: number;
  applied_rate: number | null;
  original_net_usd: number | null;
  expected_net_usd: number;
  implied_rate: number | null;
  difference_usd: number | null;
  reference: string | null;
  report_business_id: string | null;
  report_adjustments: CasheaDeposit["report_adjustments"];
  adjustment_note: string | null;
  created_by: string;
  created_at: string;
  order_ids: string[];
};

export type CasheaReconciliationOrdersFilter = {
  orderNumbers: readonly string[];
  from: string;
  to: string;
};

export type CasheaDepositReversal = {
  requestId: string;
  depositId: string;
  note: string;
};

export type RevertedCasheaDepositReceipt = Omit<CasheaDepositReceipt, "order_ids"> & {
  reverted_at: string;
  reverted_by: string;
  revert_note: string;
  reopened_order_ids: string[];
};

export type CasheaDepositWithOrders = CasheaDeposit & {
  cashea_orders: Pick<CasheaOrder, "order_number">[];
  report_business_name?: string | null;
  created_by_fullname?: string | null;
  reverted_by_fullname?: string | null;
};

export type CasheaOrderAdjustment = {
  requestId: string;
  orderId: string;
  order: CasheaOrderInput;
  note: string;
};

export type AdjustedCasheaOrderReceipt = Omit<AttachedCasheaOrderReceipt, "attached_at"> & {
  attached_at: string | null;
  adjustment: CasheaOrderAdjustmentAudit;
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

export type CasheaSettings = {
  serviceFeePct: number;
  advanceFeePct: number;
  ivaPct: number;
  islrPct: number;
};

export type CasheaSettingsUpdate = CasheaSettings & {
  applyToPending: boolean;
};
