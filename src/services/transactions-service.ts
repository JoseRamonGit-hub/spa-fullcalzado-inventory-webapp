import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./read-all-pages";
import type {
  CalendarDateRange,
  ConfirmCasheaSalePayload,
  ConfirmSalePayload,
  ConfirmedCasheaOrderReceipt,
  ConfirmedCasheaSaleReceipt,
  ConfirmedSaleReceipt,
  ConfirmedSaleReceiptLine,
  DocumentProduct,
  SaleLine,
  SaleLinkedCasheaOrder,
  SaleLinkedReturn,
  SaleProductLine,
  SaleRecord,
  SalesSummaryMetrics,
} from "@/types";
import type { Database, Json } from "@/types/supabase";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

const SALE_SELECT = `
  id,
  business_id,
  sale_id,
  source_kind,
  user_id,
  seller_fullname,
  date,
  time,
  created_at,
  exchange_rate,
  line_count,
  quantity,
  total_usd,
  total_ves,
  products_total_usd,
  products_total_ves,
  surcharge_usd,
  surcharge_ves,
  lines,
  cashea_order_id,
  cashea_order_number,
  cashea_order_status,
  cashea_order_void_reason,
  cashea_order_total_usd,
  cashea_order_discrepancy_usd,
  has_cashea_discrepancy,
  replacement_return_id,
  replacement_return_date,
  origin_return_id,
  origin_return_date
` as const;

const SALE_LINE_SELECT = `
  id,
  product_id,
  quantity,
  price_usd,
  product_code,
  product_description,
  is_current_product_reference
` as const;

type ApiSalesRow = Database["api"]["Views"]["sales"]["Row"];
type ApiConfirmSaleRow = Database["api"]["Functions"]["confirm_sale"]["Returns"][number];
type ApiConfirmCasheaSaleRow = Database["api"]["Functions"]["confirm_cashea_sale"]["Returns"][number];
type ApiSaleLineRow = Pick<
  Database["api"]["Views"]["sale_lines"]["Row"],
  | "id"
  | "product_id"
  | "quantity"
  | "price_usd"
  | "product_code"
  | "product_description"
  | "is_current_product_reference"
>;

export type TransactionsFilter = CalendarDateRange & { saleId?: string };

function toDocumentProduct(code: string, description: string, isCurrentReference: boolean): DocumentProduct {
  return isCurrentReference ? { code, description, currentReference: true } : { code, description };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseSaleLineFields(value: Json, errorMessage: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorMessage);
  }
  const line = value as Record<string, unknown>;
  if (
    typeof line.id !== "string" ||
    typeof line.product_id !== "string" ||
    typeof line.product_code !== "string" ||
    typeof line.product_description !== "string" ||
    !isFiniteNumber(line.quantity) ||
    !isFiniteNumber(line.price_usd) ||
    !isFiniteNumber(line.price_ves) ||
    !isFiniteNumber(line.total_usd) ||
    !isFiniteNumber(line.total_ves)
  ) {
    throw new Error(errorMessage);
  }
  return {
    raw: line,
    id: line.id,
    product_id: line.product_id,
    product_code: line.product_code,
    product_description: line.product_description,
    quantity: line.quantity,
    price_usd: line.price_usd,
    price_ves: line.price_ves,
    total_usd: line.total_usd,
    total_ves: line.total_ves,
  };
}

function toEmbeddedSaleLine(value: Json): SaleLine {
  const errorMessage = "Respuesta inválida de renglón de venta";
  const parsed = parseSaleLineFields(value, errorMessage);
  if (typeof parsed.raw.is_current_product_reference !== "boolean") {
    throw new Error(errorMessage);
  }

  return {
    id: parsed.id,
    product_id: parsed.product_id,
    quantity: parsed.quantity,
    price_usd: parsed.price_usd,
    price_ves: parsed.price_ves,
    total_usd: parsed.total_usd,
    total_ves: parsed.total_ves,
    products: toDocumentProduct(
      parsed.product_code,
      parsed.product_description,
      parsed.raw.is_current_product_reference,
    ),
  };
}

function toConfirmedSaleReceiptLine(value: Json): ConfirmedSaleReceiptLine {
  const errorMessage = "Respuesta inválida del comprobante de venta";
  const parsed = parseSaleLineFields(value, errorMessage);
  if (!isFiniteNumber(parsed.raw.line_number)) {
    throw new Error(errorMessage);
  }

  return {
    id: parsed.id,
    line_number: parsed.raw.line_number,
    product_id: parsed.product_id,
    product_code: parsed.product_code,
    product_description: parsed.product_description,
    quantity: parsed.quantity,
    price_usd: parsed.price_usd,
    price_ves: parsed.price_ves,
    total_usd: parsed.total_usd,
    total_ves: parsed.total_ves,
  };
}

function toConfirmedSaleReceipt(row: ApiConfirmSaleRow): ConfirmedSaleReceipt {
  if (!Array.isArray(row.lines) || row.lines.length === 0) {
    throw new Error("Respuesta inválida del comprobante de venta");
  }

  return {
    sale_id: row.sale_id,
    business_id: row.business_id,
    user_id: row.user_id,
    date: row.date,
    time: row.time,
    created_at: row.created_at,
    exchange_rate: row.exchange_rate,
    products_total_usd: row.products_total_usd,
    products_total_ves: row.products_total_ves,
    surcharge_usd: row.surcharge_usd,
    surcharge_ves: row.surcharge_ves,
    total_usd: row.total_usd,
    total_ves: row.total_ves,
    lines: row.lines.map(toConfirmedSaleReceiptLine),
  };
}

function toConfirmedCasheaOrderReceipt(value: Json): ConfirmedCasheaOrderReceipt {
  const errorMessage = "Respuesta inválida de la orden Cashea confirmada";
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorMessage);
  }
  const order = value as Record<string, unknown>;
  if (
    typeof order.id !== "string" ||
    typeof order.order_number !== "string" ||
    typeof order.invoice_number !== "string" ||
    (order.status !== "pending" && order.status !== "collected" && order.status !== "voided") ||
    !isFiniteNumber(order.total_usd) ||
    !isFiniteNumber(order.paid_today_usd) ||
    !isFiniteNumber(order.paid_today_ves) ||
    !isFiniteNumber(order.financed_usd) ||
    !isFiniteNumber(order.coupon_usd) ||
    !isFiniteNumber(order.initial_coupon_usd) ||
    !isFiniteNumber(order.receivable_usd) ||
    !isFiniteNumber(order.receivable_ves) ||
    !isFiniteNumber(order.expected_net_usd) ||
    !isFiniteNumber(order.exchange_rate) ||
    typeof order.is_squared !== "boolean"
  ) {
    throw new Error(errorMessage);
  }

  return {
    id: order.id,
    order_number: order.order_number,
    invoice_number: order.invoice_number,
    status: order.status,
    total_usd: order.total_usd,
    paid_today_usd: order.paid_today_usd,
    paid_today_ves: order.paid_today_ves,
    financed_usd: order.financed_usd,
    coupon_usd: order.coupon_usd,
    initial_coupon_usd: order.initial_coupon_usd,
    receivable_usd: order.receivable_usd,
    receivable_ves: order.receivable_ves,
    expected_net_usd: order.expected_net_usd,
    exchange_rate: order.exchange_rate,
    is_squared: order.is_squared,
  };
}

function toConfirmedCasheaSaleReceipt(row: ApiConfirmCasheaSaleRow): ConfirmedCasheaSaleReceipt {
  return {
    ...toConfirmedSaleReceipt(row),
    cashea_order: toConfirmedCasheaOrderReceipt(row.cashea_order),
  };
}

function toSaleProductLine(row: ApiSaleLineRow): SaleProductLine {
  if (
    !row.id ||
    !row.product_id ||
    row.quantity === null ||
    row.price_usd === null ||
    row.product_code === null ||
    row.product_description === null ||
    row.is_current_product_reference === null
  ) {
    throw new Error("Respuesta inválida de renglón de venta");
  }

  return {
    id: row.id,
    product_id: row.product_id,
    quantity: row.quantity,
    price_usd: row.price_usd,
    products: toDocumentProduct(row.product_code, row.product_description, row.is_current_product_reference),
  };
}

function toSaleRecord(row: ApiSalesRow): SaleRecord {
  if (
    !row.id ||
    !row.business_id ||
    (row.source_kind !== "sale" && row.source_kind !== "legacy") ||
    !row.user_id ||
    !row.date ||
    !row.time ||
    !isFiniteNumber(row.exchange_rate) ||
    !isFiniteNumber(row.line_count) ||
    !isFiniteNumber(row.quantity) ||
    !isFiniteNumber(row.total_usd) ||
    !isFiniteNumber(row.total_ves) ||
    !isFiniteNumber(row.products_total_usd) ||
    !isFiniteNumber(row.products_total_ves) ||
    !isFiniteNumber(row.surcharge_usd) ||
    !isFiniteNumber(row.surcharge_ves) ||
    !Array.isArray(row.lines) ||
    row.lines.length === 0
  ) {
    throw new Error("Respuesta inválida de venta");
  }

  const casheaOrder: SaleLinkedCasheaOrder | null =
    row.cashea_order_id && row.cashea_order_number && row.cashea_order_status
      ? {
          id: row.cashea_order_id,
          order_number: row.cashea_order_number,
          status: row.cashea_order_status,
          void_reason: row.cashea_order_void_reason,
          ...(row.cashea_order_total_usd != null ? { total_usd: row.cashea_order_total_usd } : {}),
          ...(row.cashea_order_discrepancy_usd != null ? { discrepancy_usd: row.cashea_order_discrepancy_usd } : {}),
          ...(row.has_cashea_discrepancy ? { has_pending_discrepancy: true } : {}),
        }
      : null;

  const linkedReturn: SaleLinkedReturn | null =
    row.replacement_return_id && row.replacement_return_date
      ? { id: row.replacement_return_id, date: row.replacement_return_date, kind: "replacement" }
      : row.origin_return_id && row.origin_return_date
        ? { id: row.origin_return_id, date: row.origin_return_date, kind: "origin" }
        : null;

  return {
    id: row.id,
    business_id: row.business_id,
    sale_id: row.sale_id,
    source_kind: row.source_kind,
    user_id: row.user_id,
    seller_fullname: row.seller_fullname,
    date: row.date,
    time: row.time,
    created_at: row.created_at,
    exchange_rate: row.exchange_rate,
    line_count: row.line_count,
    quantity: row.quantity,
    total_usd: row.total_usd,
    total_ves: row.total_ves,
    products_total_usd: row.products_total_usd,
    products_total_ves: row.products_total_ves,
    surcharge_usd: row.surcharge_usd,
    surcharge_ves: row.surcharge_ves,
    lines: row.lines.map(toEmbeddedSaleLine),
    cashea_order: casheaOrder,
    linked_return: linkedReturn,
  };
}

export const transactionsService = {
  getSaleLines: async (businessId: string, saleId: string, signal: AbortSignal): Promise<SaleProductLine[]> => {
    const query = supabase
      .schema("api")
      .from("sale_lines")
      .select(SALE_LINE_SELECT)
      .eq("business_id", businessId)
      .eq("sale_id", saleId)
      .order("line_number", { ascending: true, nullsFirst: false })
      .order("created_at")
      .order("id")
      .abortSignal(signal);

    return (await readAllPages(query)).map(toSaleProductLine);
  },

  getAll: async (businessId: string, filter?: TransactionsFilter): Promise<SaleRecord[]> => {
    let query = supabase.schema("api").from("sales").select(SALE_SELECT).eq("business_id", businessId);

    const { from, to } = normalizeCalendarDateRange(filter);
    if (filter?.saleId) {
      query = query.eq("sale_id", filter.saleId);
    } else if (from || to) {
      if (from) query = query.gte("date", from);
      if (to) query = query.lte("date", to);
    } else {
      query = query.eq("date", formatDateForBackend(new Date()));
    }

    const orderedQuery = query
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    return (await readAllPages(orderedQuery)).map(toSaleRecord);
  },

  getSummary: async (businessId: string, range?: CalendarDateRange): Promise<SalesSummaryMetrics> => {
    const { from, to } = normalizeCalendarDateRange(range);
    const { data, error } = await supabase.schema("api").rpc("get_sales_summary", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });

    if (error) throw toServiceError(error);

    const summary = data?.[0];
    if (!summary) throw new Error("No se pudo obtener el resumen de ventas");

    return {
      salesCount: summary.sales_count,
      totalUsd: summary.total_usd,
      totalVes: summary.total_ves,
      returnsCreditUsd: summary.total_returns_usd,
      returnsCreditVes: summary.total_returns_ves,
      casheaReceivableUsd: summary.cashea_receivable_usd,
      casheaReceivableVes: summary.cashea_receivable_ves,
      casheaVoidedReturnUsd: summary.cashea_voided_return_usd,
      casheaVoidedReturnVes: summary.cashea_voided_return_ves,
      netUsd: summary.net_usd,
      netVes: summary.net_ves,
    };
  },

  /** Confirma una Venta ordinaria atómica e idempotente mediante api.confirm_sale. */
  confirmSale: async (businessId: string, payload: ConfirmSalePayload): Promise<ConfirmedSaleReceipt> => {
    const { data, error } = await supabase.schema("api").rpc("confirm_sale", {
      p_business_id: businessId,
      p_request_id: payload.requestId,
      p_lines: payload.lines as Json,
      p_exchange_rate: payload.exchangeRate,
      p_surcharge_usd: payload.surchargeUsd ?? 0,
    });

    if (error) throw toServiceError(error);

    const receipt = data?.[0];
    if (!receipt) throw new Error("No se recibió el comprobante de la venta");

    return toConfirmedSaleReceipt(receipt);
  },

  /** Confirma una Venta Cashea atómica e idempotente junto con su Orden mediante api.confirm_cashea_sale. */
  confirmCasheaSale: async (
    businessId: string,
    payload: ConfirmCasheaSalePayload,
  ): Promise<ConfirmedCasheaSaleReceipt> => {
    const { data, error } = await supabase.schema("api").rpc("confirm_cashea_sale", {
      p_business_id: businessId,
      p_request_id: payload.requestId,
      p_lines: payload.lines as Json,
      p_exchange_rate: payload.exchangeRate,
      p_cashea: payload.cashea as Json,
      p_surcharge_usd: payload.surchargeUsd ?? 0,
    });

    if (error) throw toServiceError(error);

    const receipt = data?.[0];
    if (!receipt) throw new Error("No se recibió el comprobante de la venta Cashea");

    return toConfirmedCasheaSaleReceipt(receipt);
  },
};
