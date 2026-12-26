import type { CasheaOrder, CasheaOrderInput } from "./cashea";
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

export type SaleLinkedCasheaOrder = Pick<CasheaOrder, "id" | "order_number" | "status" | "void_reason">;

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
  lines: SaleLine[];
  cashea_order: SaleLinkedCasheaOrder | null;
  linked_return: SaleLinkedReturn | null;
};

type DocumentLine<Row> = Omit<Row, "product_code" | "product_description"> & {
  products: DocumentProduct;
};

export type TransactionWithRelations = DocumentLine<Transaction> & {
  users: Pick<User, "fullname">;
  sales: {
    cashea_orders: Pick<CasheaOrder, "id" | "order_number" | "status" | "void_reason">[];
    replacement_returns?: Pick<Return, "id" | "date">[];
    origin_returns?: Pick<Return, "id" | "date">[];
  } | null;
};

export type ReturnItemWithProduct = DocumentLine<ReturnItem>;
export type ReturnTransactionWithProduct = DocumentLine<Transaction>;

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

export type ProcessSalePayload = {
  p_items: PricedProductLineInput[];
  p_exchange_rate: number;
  p_cashea?: CasheaOrderInput;
};
