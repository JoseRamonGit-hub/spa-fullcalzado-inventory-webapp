import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./readAllPages";
import { formatDateForBackend, normalizeCalendarDateRange, TIMEZONE_CCS } from "@/utils/formatters";
import type {
  CalendarDateRange,
  CasheaCollectionStatus,
  CasheaDepositInput,
  CasheaDepositReversal,
  CasheaDepositWithOrders,
  CasheaOrder,
  CasheaOrderAdjustment,
  CasheaOrderDetail,
  CasheaOrderInput,
  CasheaOrderVoid,
  CasheaOrdersFilter,
  CasheaReceivableSummary,
  CasheaSettings,
  CasheaSettingsUpdate,
} from "@/types";

const DEFAULT_CASHEA_SETTINGS: CasheaSettings = { serviceFeePct: 4, advanceFeePct: 4 };

type FilterableOrdersQuery<TQuery> = {
  eq: (column: "business_id" | "status", value: string) => TQuery;
  gte: (column: "sale_date", value: string) => TQuery;
  lte: (column: "sale_date", value: string) => TQuery;
};

/** Aplica el negocio, el estado y el rango de fechas de venta de una lista de órdenes. */
function filterOrders<TQuery extends FilterableOrdersQuery<TQuery>>(
  query: TQuery,
  businessId: string,
  filter: CasheaOrdersFilter,
): TQuery {
  let filtered = query.eq("business_id", businessId);
  if (filter.status) filtered = filtered.eq("status", filter.status);
  if (filter.from) filtered = filtered.gte("sale_date", filter.from);
  if (filter.to) filtered = filtered.lte("sale_date", filter.to);
  return filtered;
}

export const casheaService = {
  getOrder: async (businessId: string, orderId: string, signal: AbortSignal): Promise<CasheaOrderDetail | null> => {
    const { data, error } = await supabase
      .from("cashea_orders")
      .select(
        `*,
        adjustments:cashea_order_adjustments(id, created_at, note),
        depositReversals:cashea_order_deposit_reversals(
          deposit_id, collected_at, deposit:cashea_deposits(reverted_at, revert_note)
        )`,
      )
      .eq("business_id", businessId)
      .eq("id", orderId)
      .abortSignal(signal)
      .maybeSingle();

    if (error) throw toServiceError(error);
    if (!data) return null;
    const { adjustments, depositReversals, ...order } = data;
    return { ...order, activity: { adjustments, depositReversals } };
  },

  getOrders: async (businessId: string, filter: CasheaOrdersFilter): Promise<CasheaOrder[]> => {
    const query = filterOrders(supabase.from("cashea_orders").select("*"), businessId, filter)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false });

    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data;
  },

  /** Ventas Cashea del día y anulaciones por devolución de ventas anteriores. */
  getOrdersForCashClose: async (businessId: string, date: string, closedAt?: string) => {
    const nextDay = new Date(`${date}T12:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    const dayStart = JSON.stringify(`${date} 00:00:00 ${TIMEZONE_CCS}`);
    const dayEnd = JSON.stringify(`${formatDateForBackend(nextDay)} 00:00:00 ${TIMEZONE_CCS}`);
    const cutoff = closedAt ? JSON.stringify(closedAt) : undefined;
    const saleStatuses = ["status.neq.voided", `and(void_reason.eq.customer_return,voided_at.gte.${dayEnd})`];
    if (cutoff) saleStatuses.push(`voided_at.gt.${cutoff}`);

    const sales = `and(sale_date.eq.${JSON.stringify(date)},or(${saleStatuses.join(",")}))`;
    const reversals = [
      `sale_date.lt.${JSON.stringify(date)}`,
      "status.eq.voided",
      "void_reason.eq.customer_return",
      `voided_at.gte.${dayStart}`,
      `voided_at.lt.${dayEnd}`,
    ];
    if (cutoff) reversals.push(`voided_at.lte.${cutoff}`);

    const query = supabase
      .from("cashea_orders")
      .select(
        "*, sale:sales!cashea_orders_business_sale_fkey(transactions!transactions_business_sale_fkey(quantity, total_usd, total_ves))",
      )
      .eq("business_id", businessId)
      .or(`${sales},and(${reversals.join(",")})`)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id");
    if (closedAt) query.lte("created_at", closedAt);

    return readAllPages(query);
  },

  /** Cuántas órdenes hay con cada filtro, contadas en la base sin traer las filas. */
  getOrderCounts: async <TKey extends string>(
    businessId: string,
    filters: Record<TKey, CasheaOrdersFilter>,
  ): Promise<Record<TKey, number>> => {
    const entries = await Promise.all(
      (Object.entries(filters) as [TKey, CasheaOrdersFilter][]).map(async ([key, filter]) => {
        const query = supabase.from("cashea_orders").select("id", { count: "exact", head: true });
        const { count, error } = await filterOrders(query, businessId, filter);

        if (error) throw toServiceError(error);
        return [key, count ?? 0] as const;
      }),
    );

    return Object.fromEntries(entries) as Record<TKey, number>;
  },

  getCollectionStatus: async (businessId: string, range?: CalendarDateRange): Promise<CasheaCollectionStatus[]> => {
    const { from, to } = normalizeCalendarDateRange(range);
    const { data, error } = await supabase.rpc("get_cashea_collection_status", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });

    if (error) throw toServiceError(error);
    return data;
  },

  getReceivableSummary: async (
    businessId: string,
    range?: CalendarDateRange,
    signal?: AbortSignal,
  ): Promise<CasheaReceivableSummary> => {
    const { from, to } = normalizeCalendarDateRange(range);
    let query = supabase.rpc("get_cashea_receivable_summary", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.single();

    if (error) throw toServiceError(error);
    return data;
  },

  getSaleTotalUsd: async (businessId: string, saleId: string): Promise<number> => {
    const { data, error } = await supabase
      .from("transactions")
      .select("total_usd")
      .eq("business_id", businessId)
      .eq("sale_id", saleId);

    if (error) throw toServiceError(error);
    return data.reduce((totalCents, line) => totalCents + Math.round((line.total_usd ?? 0) * 100), 0) / 100;
  },

  attachOrder: async (businessId: string, saleId: string, order: CasheaOrderInput): Promise<string> => {
    const { data, error } = await supabase.rpc("attach_cashea_order", {
      p_business_id: businessId,
      p_sale_id: saleId,
      p_cashea: order,
    });

    if (error) throw toServiceError(error);
    return data;
  },

  voidOrder: async (businessId: string, { orderId, reason, note }: CasheaOrderVoid): Promise<void> => {
    const { error } = await supabase.rpc("void_cashea_order", {
      p_business_id: businessId,
      p_order_id: orderId,
      p_reason: reason,
      p_note: note,
    });

    if (error) throw toServiceError(error);
  },

  adjustOrder: async (businessId: string, { orderId, order, note }: CasheaOrderAdjustment): Promise<void> => {
    const { error } = await supabase.rpc("adjust_cashea_order", {
      p_business_id: businessId,
      p_order_id: orderId,
      p_order_number: order.order_number,
      p_invoice_number: order.invoice_number,
      p_coupon_usd: order.coupon_usd ?? 0,
      p_total_usd: order.total_usd,
      p_paid_today_usd: order.paid_today_usd,
      p_financed_usd: order.financed_usd,
      p_note: note,
    });

    if (error) throw toServiceError(error);
  },

  getDeposit: async (businessId: string, depositId: string): Promise<CasheaDepositWithOrders> => {
    const { data, error } = await supabase
      .from("cashea_deposits")
      .select("*, cashea_orders(order_number)")
      .eq("business_id", businessId)
      .eq("id", depositId)
      .single();

    if (error) throw toServiceError(error);
    return data;
  },

  registerDeposit: async (businessId: string, deposit: CasheaDepositInput): Promise<string> => {
    const { data, error } = await supabase.rpc("register_cashea_deposit", {
      p_business_id: businessId,
      p_order_ids: deposit.orderIds,
      p_received_ves: deposit.receivedVes,
      p_deposit_date: deposit.depositDate,
      p_applied_rate: deposit.appliedRate ?? undefined,
      p_reference: deposit.reference ?? undefined,
    });

    if (error) throw toServiceError(error);
    return data;
  },

  revertDeposit: async (businessId: string, { depositId, note }: CasheaDepositReversal): Promise<void> => {
    const { error } = await supabase.rpc("revert_cashea_deposit", {
      p_business_id: businessId,
      p_deposit_id: depositId,
      p_note: note,
    });

    if (error) throw toServiceError(error);
  },

  getSettings: async (businessId: string): Promise<CasheaSettings> => {
    const { data, error } = await supabase
      .from("app_settings")
      .select("cashea_service_fee_pct, cashea_advance_fee_pct")
      .eq("business_id", businessId)
      .maybeSingle();

    if (error) throw toServiceError(error);
    if (!data) return DEFAULT_CASHEA_SETTINGS;
    return { serviceFeePct: data.cashea_service_fee_pct, advanceFeePct: data.cashea_advance_fee_pct };
  },

  updateSettings: async (
    businessId: string,
    { serviceFeePct, advanceFeePct, applyToPending }: CasheaSettingsUpdate,
  ): Promise<number> => {
    const { data, error } = await supabase.rpc("update_cashea_settings", {
      p_business_id: businessId,
      p_service_fee_pct: serviceFeePct,
      p_advance_fee_pct: advanceFeePct,
      p_apply_to_pending: applyToPending,
    });

    if (error) throw toServiceError(error);
    return data;
  },
};
