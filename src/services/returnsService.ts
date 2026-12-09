import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type {
  CalendarDateRange,
  LinkedSaleReturnSummary,
  ProcessReturnPayload,
  Return,
  ReturnWithRelations,
} from "@/types/index";
import type { Json } from "@/types/supabase";
import { formatDateForBackend, getSingleCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { fromCents, toCents } from "@/utils/money";
import { readAllPages } from "./readAllPages";
import type { QueryData } from "@supabase/supabase-js";

const RETURN_WITH_RELATIONS_SELECT = `
  *,
  users(fullname),
  return_items(*, products(code, description)),
  transactions(*, products(code, description)),
  origin_cashea_order:cashea_orders!returns_business_origin_cashea_order_fkey(
    id, order_number, paid_today_usd, financed_usd, initial_coupon_usd, total_usd, void_exchange_rate
  ),
  replacement_sale:sales!returns_business_replacement_sale_fkey(
    id, date,
    transactions!transactions_business_sale_fkey(total_usd, total_ves),
    cashea_orders!cashea_orders_business_sale_fkey(
      id, order_number, paid_today_usd, exchange_rate,
      cashea_order_adjustments!cashea_order_adjustments_business_order_fkey(previous_paid_today_usd)
    )
  )
` as const;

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
  replacement_sale: sale,
  ...record
}: QueryData<ReturnType<typeof selectReturns>>[number]): ReturnWithRelations {
  if (!sale) return { ...record, replacement_sale: null };
  const order = sale.cashea_orders[0];

  const totals = sale.transactions.reduce(
    (sum, line) => ({
      usd: sum.usd + toCents(line.total_usd ?? 0),
      ves: sum.ves + toCents(line.total_ves ?? 0),
    }),
    { usd: 0, ves: 0 },
  );

  return {
    ...record,
    replacement_sale: {
      id: sale.id,
      date: sale.date,
      total_usd: fromCents(totals.usd),
      total_ves: fromCents(totals.ves),
      cashea_order: order
        ? {
            id: order.id,
            order_number: order.order_number,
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
    if (type) query = query.eq("type", type);
    if (normalized.from || normalized.to) {
      if (normalized.from) query = query.gte("date", normalized.from);
      if (normalized.to) query = query.lte("date", normalized.to);
      if (closedAt && getSingleCalendarDate(normalized)) {
        query = query.lte("created_at", closedAt);
      }
      return (await readAllPages(query.order("id"))).map(mapReturnRecord);
    }

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    query = query.gte("date", formatDateForBackend(cutoff));
    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data.map(mapReturnRecord);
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

    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data;
  },
};
