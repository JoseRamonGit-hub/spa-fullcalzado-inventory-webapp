import type { CasheaOrder, CasheaOrderInput, CasheaOrderStatus } from "./cashea";
import type { User } from "./core";
import type { Product } from "./inventory";
import type { Tables, TablesInsert, TablesUpdate } from "./supabase";

export type Transaction = Tables<"transactions">;
export type CashClose = Tables<"cash_closes">;
export type Return = Tables<"returns">;
export type ReturnItem = Tables<"return_items">;
export type Sale = Tables<"sales">;

export type TransactionInsert = TablesInsert<"transactions">;
export type CashCloseInsert = TablesInsert<"cash_closes">;
export type ReturnInsert = TablesInsert<"returns">;
export type ReturnItemInsert = TablesInsert<"return_items">;
export type SaleInsert = TablesInsert<"sales">;

export type TransactionCreateInput = Omit<TransactionInsert, "business_id">;
export type TransactionUpdate = TablesUpdate<"transactions">;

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
  totalUsd?: number;
  totalVes?: number;
  returnsCreditUsd?: number;
  returnsCreditVes?: number;
  casheaReceivableUsd?: number;
  casheaReceivableVes?: number;
  casheaVoidedReturnUsd?: number;
  casheaVoidedReturnVes?: number;
  netUsd: number;
  netVes: number;
};

export type UnclosedCashCloseDay = {
  date: string;
  summary: CashCloseSummary;
};

export type DocumentProduct = Pick<Product, "code" | "description"> & { currentReference?: boolean };

export type SaleSourceKind = "sale" | "legacy";

export type SaleProductLine = {
  id: string;
  product_id: string;
  quantity: number;
  price_usd: number;
  products: DocumentProduct;
};

export type SaleLine = SaleProductLine & {
  price_ves: number;
  total_usd: number;
  total_ves: number;
};

export type SaleLinkedCasheaOrder = Pick<CasheaOrder, "id" | "order_number" | "status" | "void_reason"> & {
  total_usd?: number | null;
  discrepancy_usd?: number | null;
  has_pending_discrepancy?: boolean;
};

export type SaleLinkedReturn = {
  id: string;
  date: string;
  kind: "replacement" | "origin";
};

export type SaleRecord = {
  id: string;
  business_id: string;
  sale_id: string | null;
  source_kind: SaleSourceKind;
  user_id: string;
  seller_fullname: string | null;
  date: string;
  time: string;
  created_at: string | null;
  exchange_rate: number;
  line_count: number;
  quantity: number;
  total_usd: number;
  total_ves: number;
  products_total_usd: number;
  products_total_ves: number;
  surcharge_usd: number;
  surcharge_ves: number;
  lines: SaleLine[];
  cashea_order: SaleLinkedCasheaOrder | null;
  linked_return: SaleLinkedReturn | null;
};

type DocumentLine<Row> = Omit<Row, "product_code" | "product_description"> & {
  products: DocumentProduct;
};

export type DeliveryKind = "sale" | "exchange" | "legacy_sale";

export type ReturnDeliveryOrigin =
  | { kind: "sale"; saleId: string; date: string }
  | { kind: "legacy_sale"; transactionId: string; date: string }
  | { kind: "exchange"; returnId: string; date: string };

export type ReturnableDelivery = {
  id: string;
  business_id: string;
  delivery_kind: DeliveryKind;
  sale_id: string | null;
  return_id: string | null;
  line_number: number | null;
  product_id: string;
  product_code: string;
  product_description: string;
  is_current_product_reference: boolean;
  delivered_quantity: number;
  returned_quantity: number;
  available_quantity: number;
  price_usd: number;
  price_ves: number;
  total_usd: number;
  total_ves: number;
  exchange_rate: number;
  user_id: string;
  date: string;
  time: string;
  created_at: string | null;
};

export type ReturnItemOriginTransaction = {
  id: string;
  sale_id: string | null;
  return_id: string | null;
  date: string;
  quantity: number;
  price_usd: number;
  product_code: string | null;
  product_description: string | null;
};

export type ReturnSubsequentReturnLink = {
  id: string;
  return_id: string;
  quantity: number;
  return_type: Return["type"];
  date: string;
};

export type ReturnItemWithProduct = DocumentLine<ReturnItem> & {
  origin_transaction?: ReturnItemOriginTransaction | null;
};
export type ReturnTransactionWithProduct = DocumentLine<Transaction> & {
  subsequent_return_items?: ReturnSubsequentReturnLink[];
};

type ReturnCasheaOrder = Pick<
  CasheaOrder,
  "id" | "order_number" | "paid_today_usd" | "financed_usd" | "initial_coupon_usd" | "total_usd" | "void_exchange_rate"
>;

export type ReturnReplacementTransaction = DocumentLine<
  Pick<Transaction, "id" | "quantity" | "total_usd" | "total_ves">
>;

type ReturnOriginSale = Pick<Tables<"sales">, "id" | "date"> & {
  cashea_order: Pick<CasheaOrder, "id" | "order_number" | "status" | "void_reason"> | null;
};

type ReturnReplacementSale = Pick<Tables<"sales">, "id" | "date"> & {
  total_usd: number;
  total_ves: number;
  transactions?: ReturnReplacementTransaction[];
  cashea_order:
    | (Pick<CasheaOrder, "id" | "order_number" | "exchange_rate"> & {
        status?: CasheaOrder["status"];
        void_reason?: CasheaOrder["void_reason"];
        original_paid_today_usd: number;
      })
    | null;
};

export type ReturnWithRelations = Return & {
  users: Pick<User, "fullname">;
  return_items: ReturnItemWithProduct[];
  transactions: ReturnTransactionWithProduct[];
  origin_sale?: ReturnOriginSale | null;
  origin_cashea_order: ReturnCasheaOrder | null;
  replacement_sale: ReturnReplacementSale | null;
};

export type PricedProductLineInput = {
  product_id: string;
  quantity: number;
  price_usd: number;
  price_ves: number;
};

export type ReturnLineInput = {
  product_id: string;
  quantity: number;
  price_usd: number;
  origin_transaction_id?: string;
};

export type ConfirmStandaloneRefundPayload = {
  requestId: string;
  returnedItems: ReturnLineInput[];
  exchangeRate: number;
  notes?: string;
};

export type ReturnReceiptLine = {
  id: string;
  product_id: string;
  product_code: string;
  product_description: string;
  quantity: number;
  price_usd: number;
  price_ves: number;
  total_usd: number;
  total_ves: number;
  origin_transaction_id?: string | null;
  origin_delivery_kind?: DeliveryKind | null;
  origin_sale_id?: string | null;
  origin_return_id?: string | null;
};

export type ReturnReceiptBase = {
  return_id: string;
  business_id: string;
  user_id: string;
  type: Return["type"];
  credit_usd: number;
  credit_ves: number;
  difference_usd: number;
  difference_ves: number;
  exchange_rate: number;
  date: string;
  time: string;
  created_at: string | null;
  notes: string | null;
  origin_sale_id: string | null;
  origin_cashea_order_id: string | null;
  replacement_sale_id: string | null;
  returned_items: ReturnReceiptLine[];
};

export type StandaloneRefundReceipt = ReturnReceiptBase;

export type ConfirmExchangePayload = {
  requestId: string;
  returnedItems: ReturnLineInput[];
  exchangeItems: ReturnLineInput[];
  exchangeRate: number;
  notes?: string;
};

export type ExchangeReceiptExitLine = ReturnReceiptLine & {
  line_number: number;
};

export type OrdinaryExchangeReceipt = ReturnReceiptBase & {
  new_purchase_usd: number;
  new_purchase_ves: number;
  exchange_items: ExchangeReceiptExitLine[];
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

export type LinkedSaleReturnSummary = Pick<Return, "id" | "type" | "date" | "credit_usd">;

export type ConfirmSaleLineInput = {
  product_id: string;
  quantity: number;
  price_usd: number;
};

export type ConfirmSalePayload = {
  requestId: string;
  lines: ConfirmSaleLineInput[];
  exchangeRate: number;
  surchargeUsd?: number;
};

export type ConfirmCasheaSalePayload = ConfirmSalePayload & {
  cashea: CasheaOrderInput;
};

export type ConfirmedSaleReceiptLine = {
  id: string;
  line_number: number;
  product_id: string;
  product_code: string;
  product_description: string;
  quantity: number;
  price_usd: number;
  price_ves: number;
  total_usd: number;
  total_ves: number;
};

export type ConfirmedSaleReceipt = {
  sale_id: string;
  business_id: string;
  user_id: string;
  date: string;
  time: string;
  created_at: string;
  exchange_rate: number;
  products_total_usd: number;
  products_total_ves: number;
  surcharge_usd: number;
  surcharge_ves: number;
  total_usd: number;
  total_ves: number;
  lines: ConfirmedSaleReceiptLine[];
};

export type ConfirmedCasheaOrderReceipt = {
  id: string;
  order_number: string;
  invoice_number: string;
  status: CasheaOrderStatus;
  total_usd: number;
  paid_today_usd: number;
  paid_today_ves: number;
  financed_usd: number;
  coupon_usd: number;
  initial_coupon_usd: number;
  receivable_usd: number;
  receivable_ves: number;
  expected_net_usd: number;
  exchange_rate: number;
  is_squared: boolean;
};

export type ConfirmedCasheaSaleReceipt = ConfirmedSaleReceipt & {
  cashea_order: ConfirmedCasheaOrderReceipt;
};
