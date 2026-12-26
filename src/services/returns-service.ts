import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type {
  CalendarDateRange,
  ConfirmExchangePayload,
  ConfirmStandaloneRefundPayload,
  LinkedSaleReturnSummary,
  OrdinaryExchangeReceipt,
  ProcessReturnPayload,
  Return,
  ReturnableDelivery,
  ReturnDeliveryOrigin,
  ReturnWithRelations,
  StandaloneRefundReceipt,
} from "@/types";
import type { Json } from "@/types/supabase";
import { formatDateForBackend, getSingleCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { fromCents, toCents } from "@/utils/money";
import { readAllPages } from "./read-all-pages";
import { withDocumentProduct } from "./document-product";
import type { QueryData } from "@supabase/supabase-js";

const RETURN_WITH_RELATIONS_SELECT = `
  *,
  users(fullname),
  return_items(
    *,
    products(code, description),
    origin_transaction:transactions!return_items_business_origin_transaction_product_fkey(
      id, sale_id, return_id, date, quantity, price_usd, product_code, product_description
    )
  ),
  transactions(
    *,
    products(code, description),
    subsequent_return_items:return_items!return_items_business_origin_transaction_product_fkey(
      id, return_id, quantity, returns!return_items_business_return_fkey(type, date)
    )
  ),
  origin_sale:sales!returns_business_origin_sale_fkey(
    id, date,
    cashea_orders!cashea_orders_business_sale_fkey(id, order_number, status, void_reason)
  ),
  origin_cashea_order:cashea_orders!returns_business_origin_cashea_order_fkey(
    id, order_number, paid_today_usd, financed_usd, initial_coupon_usd, total_usd, void_exchange_rate
  ),
  replacement_sale:sales!returns_business_replacement_sale_fkey(
    id, date,
    transactions!transactions_business_sale_fkey(
      id, quantity, total_usd, total_ves, product_code, product_description, products(code, description)
    ),
    cashea_orders!cashea_orders_business_sale_fkey(
      id, order_number, status, void_reason, paid_today_usd, exchange_rate,
      cashea_order_adjustments!cashea_order_adjustments_business_order_fkey(previous_paid_today_usd)
    )
  )
` as const;

const RETURNABLE_DELIVERY_COLUMNS =
  "id, business_id, delivery_kind, sale_id, return_id, line_number, product_id, product_code, product_description, is_current_product_reference, delivered_quantity, returned_quantity, available_quantity, price_usd, price_ves, total_usd, total_ves, exchange_rate, user_id, date, time, created_at" as const;

function selectReturns(businessId: string) {
  const replacementAdjustments = "replacement_sale.cashea_orders.cashea_order_adjustments";
  return (
    supabase
      .from("returns")
      .select(RETURN_WITH_RELATIONS_SELECT)
      .eq("business_id", businessId)
      .eq("origin_cashea_order.void_reason", "customer_return")
      // Solo la Orden Cashea creada con la Venta; una asociación posterior no cambia la devolución.
      .is("replacement_sale.cashea_orders.attached_at", null)
      .order("created_at", { referencedTable: replacementAdjustments, ascending: true })
      .limit(1, { referencedTable: replacementAdjustments })
      .order("created_at", { ascending: false })
  );
}

function mapReturnRecord({
  origin_sale: originSale,
  replacement_sale: sale,
  ...row
}: QueryData<ReturnType<typeof selectReturns>>[number]): ReturnWithRelations {
  const record = {
    ...row,
    return_items: row.return_items.map(({ origin_transaction: originTransaction, ...item }) => ({
      ...withDocumentProduct(item),
      origin_transaction: originTransaction ?? null,
    })),
    transactions: [...row.transactions]
      .sort((a, b) => (a.line_number ?? Number.MAX_SAFE_INTEGER) - (b.line_number ?? Number.MAX_SAFE_INTEGER))
      .map(({ subsequent_return_items: subsequentReturnItems, ...tx }) => ({
        ...withDocumentProduct(tx),
        subsequent_return_items: (subsequentReturnItems ?? []).flatMap((item) =>
          item.returns
            ? [
                {
                  id: item.id,
                  return_id: item.return_id,
                  quantity: item.quantity,
                  return_type: item.returns.type,
                  date: item.returns.date,
                },
              ]
            : [],
        ),
      })),
  };
  const mappedOriginSale = originSale
    ? {
        id: originSale.id,
        date: originSale.date,
        cashea_order:
          originSale.cashea_orders.find((order) => order.status !== "voided") ??
          originSale.cashea_orders.find((order) => order.void_reason === "customer_return") ??
          null,
      }
    : null;

  if (!sale) return { ...record, origin_sale: mappedOriginSale, replacement_sale: null };
  const order = sale.cashea_orders.find(
    (candidate) => candidate.status !== "voided" || candidate.void_reason === "customer_return",
  );

  const totals = sale.transactions.reduce(
    (sum, line) => ({
      usd: sum.usd + toCents(line.total_usd ?? 0),
      ves: sum.ves + toCents(line.total_ves ?? 0),
    }),
    { usd: 0, ves: 0 },
  );

  return {
    ...record,
    origin_sale: mappedOriginSale,
    replacement_sale: {
      id: sale.id,
      date: sale.date,
      total_usd: fromCents(totals.usd),
      total_ves: fromCents(totals.ves),
      transactions: sale.transactions.map(withDocumentProduct),
      cashea_order: order
        ? {
            id: order.id,
            order_number: order.order_number,
            status: order.status,
            void_reason: order.void_reason,
            exchange_rate: order.exchange_rate,
            original_paid_today_usd: order.cashea_order_adjustments[0]?.previous_paid_today_usd ?? order.paid_today_usd,
          }
        : null,
    },
  };
}

export type ReturnsFilter = CalendarDateRange & { type?: Return["type"]; closedAt?: string };

export const returnsService = {
  getAll: async (
    businessId: string,
    { from, to, type, closedAt }: ReturnsFilter = {},
  ): Promise<ReturnWithRelations[]> => {
    let query = selectReturns(businessId);

    const normalized = normalizeCalendarDateRange({ from, to });
    if (type) {
      if (closedAt) {
        query = query.eq("type", type);
      } else if (type === "exchange") {
        query = query.or("type.eq.exchange,replacement_sale_id.not.is.null");
      } else {
        query = query.eq("type", "refund").is("replacement_sale_id", null);
      }
    }
    if (normalized.from || normalized.to) {
      if (normalized.from) query = query.gte("date", normalized.from);
      if (normalized.to) query = query.lte("date", normalized.to);
      if (closedAt && getSingleCalendarDate(normalized)) {
        query = query.lte("created_at", closedAt);
      }
    } else {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      query = query.gte("date", formatDateForBackend(cutoff));
    }

    return (await readAllPages(query.order("id"))).map(mapReturnRecord);
  },

  getReturnableDeliveries: async (
    businessId: string,
    origin: ReturnDeliveryOrigin,
    signal?: AbortSignal,
  ): Promise<ReturnableDelivery[]> => {
    let query = supabase
      .schema("api")
      .from("returnable_deliveries")
      .select(RETURNABLE_DELIVERY_COLUMNS)
      .eq("business_id", businessId)
      .order("line_number", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    if (origin.kind === "sale") {
      query = query.eq("sale_id", origin.saleId);
    } else if (origin.kind === "exchange") {
      query = query.eq("return_id", origin.returnId);
    } else {
      query = query.eq("id", origin.transactionId);
    }

    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<ReturnableDelivery[], { merge: false }>();
    if (error) throw toServiceError(error);
    return data ?? [];
  },

  confirmStandaloneRefund: async (
    businessId: string,
    payload: ConfirmStandaloneRefundPayload,
  ): Promise<StandaloneRefundReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("confirm_standalone_refund", {
        p_business_id: businessId,
        p_request_id: payload.requestId,
        p_returned_items: payload.returnedItems as Json,
        p_exchange_rate: payload.exchangeRate,
        p_notes: payload.notes ?? undefined,
      })
      .single()
      .overrideTypes<StandaloneRefundReceipt, { merge: false }>();

    if (error) throw toServiceError(error);
    return data;
  },

  confirmExchange: async (businessId: string, payload: ConfirmExchangePayload): Promise<OrdinaryExchangeReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("confirm_exchange", {
        p_business_id: businessId,
        p_request_id: payload.requestId,
        p_returned_items: payload.returnedItems as Json,
        p_exchange_items: payload.exchangeItems as Json,
        p_exchange_rate: payload.exchangeRate,
        p_notes: payload.notes ?? undefined,
      })
      .single()
      .overrideTypes<OrdinaryExchangeReceipt, { merge: false }>();

    if (error) throw toServiceError(error);
    return data;
  },

  processReturn: async (businessId: string, payload: ProcessReturnPayload): Promise<void> => {
    const { error } = await supabase.rpc("process_return", {
      p_business_id: businessId,
      p_type: payload.p_type,
      p_returned_items: payload.p_returned_items as Json,
      p_new_items: (payload.p_new_items ?? undefined) as Json,
      p_exchange_rate: payload.p_exchange_rate,
      p_notes: payload.p_notes ?? undefined,
      p_origin_sale_id: payload.p_origin_sale_id,
      p_pending_cashea_order_id: payload.p_pending_cashea_order_id,
    });

    if (error) throw toServiceError(error);
  },

  getByOriginSale: async (
    businessId: string,
    saleId: string,
    signal?: AbortSignal,
  ): Promise<LinkedSaleReturnSummary[]> => {
    let query = supabase
      .from("returns")
      .select("id, type, date, credit_usd")
      .eq("business_id", businessId)
      .eq("origin_sale_id", saleId)
      .order("created_at", { ascending: false });
    if (signal) query = query.abortSignal(signal);

    return readAllPages(query.order("id"));
  },
};
