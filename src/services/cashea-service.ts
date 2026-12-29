import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./read-all-pages";
import {
  toAdjustedCasheaOrderReceipt,
  toAttachedCasheaOrderReceipt,
  toCasheaOrder,
  toReportOriginDeposit,
  toVoidedCasheaOrderReceipt,
  type ApiCashCloseOrderRow,
  type ApiOrderDetailRow,
} from "./cashea-api-mappers";
import { normalizeCalendarDateRange } from "@/utils/formatters";
import type {
  AdjustedCasheaOrderReceipt,
  AttachCasheaOrderPayload,
  AttachedCasheaOrderReceipt,
  CalendarDateRange,
  CasheaCashCloseOrder,
  CasheaCollectionStatus,
  CasheaDepositAcrossBusinessesResult,
  CasheaDepositInput,
  CasheaDepositReversal,
  CasheaDepositsAcrossBusinessesInput,
  CasheaDepositWithOrders,
  CasheaOrder,
  CasheaOrderAdjustment,
  CasheaOrderDetail,
  CasheaOrderStatusCounts,
  CasheaOrderVoid,
  CasheaOrdersFilter,
  CasheaReceivableSummary,
  CasheaReconciliationOrdersFilter,
  CasheaSettings,
  CasheaSettingsUpdate,
  CasheaStatusFilter,
  ProcessCasheaReturnPayload,
  ProcessCasheaReturnResult,
  VoidedCasheaOrderReceipt,
} from "@/types";
import type { Json } from "@/types/supabase";

const REPORT_ORIGIN = "report_business_id, report_business:businesses!cashea_deposits_report_business_id_fkey(name)";
const API_ORDER_COLUMNS =
  "id, business_id, sale_id, sale_date, exchange_rate, order_number, invoice_number, total_usd, paid_today_usd, financed_usd, coupon_usd, initial_coupon_usd, receivable_usd, service_fee_pct, advance_fee_pct, iva_pct, islr_pct, advance_discount_usd, expected_net_usd, status, deposit_id, collected_at, voided_at, voided_by, void_reason, void_note, created_by, created_at, attached_at, void_exchange_rate, report_business_id, report_business_name, sale_total_usd, discrepancy_usd, has_pending_discrepancy, has_adjustments" as const;

type FilterableOrdersQuery<TQuery> = {
  eq: (column: "business_id" | "status", value: string) => TQuery;
  gte: (column: "sale_date", value: string) => TQuery;
  lte: (column: "sale_date", value: string) => TQuery;
};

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

async function countOrders(businessId: string, filter: CasheaOrdersFilter, signal?: AbortSignal): Promise<number> {
  let query = filterOrders(
    supabase.schema("api").from("cashea_orders").select("id", { count: "exact", head: true }),
    businessId,
    filter,
  );
  if (signal) query = query.abortSignal(signal);

  const { count, error } = await query;

  if (error) throw toServiceError(error);
  return count ?? 0;
}

export const casheaService = {
  getOrder: async (businessId: string, orderId: string, signal?: AbortSignal): Promise<CasheaOrderDetail | null> => {
    let query = supabase
      .schema("api")
      .rpc("get_cashea_order_detail", { p_business_id: businessId, p_order_id: orderId });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.maybeSingle().overrideTypes<ApiOrderDetailRow, { merge: false }>();

    if (error) throw toServiceError(error);
    if (!data) return null;
    const { adjustments, deposit_reversals: depositReversals, ...order } = data;
    return { ...order, activity: { adjustments, depositReversals } };
  },

  getOrders: async (businessId: string, filter: CasheaOrdersFilter, signal?: AbortSignal): Promise<CasheaOrder[]> => {
    let query = filterOrders(supabase.schema("api").from("cashea_orders").select(API_ORDER_COLUMNS), businessId, filter)
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (signal) query = query.abortSignal(signal);

    const rows = await readAllPages(query);
    return rows.map(toCasheaOrder);
  },

  getOrdersForReconciliation: async (
    businessId: string,
    filter: CasheaReconciliationOrdersFilter,
    signal?: AbortSignal,
  ): Promise<CasheaOrder[]> => {
    const uniqueOrderNumbers = Array.from(
      new Set(
        filter.orderNumbers.flatMap((value) => {
          const trimmed = value.trim();
          if (!trimmed) return [];
          const stripped = trimmed.replace(/^#+/, "");
          if (!stripped) return [trimmed];
          return [stripped, `#${stripped}`];
        }),
      ),
    );
    const orderNumberChunks: string[][] = [];
    const chunkSize = 100;
    for (let index = 0; index < uniqueOrderNumbers.length; index += chunkSize) {
      orderNumberChunks.push(uniqueOrderNumbers.slice(index, index + chunkSize));
    }

    let pendingPeriodQuery = supabase
      .from("cashea_orders")
      .select("*")
      .eq("business_id", businessId)
      .eq("status", "pending")
      .gte("sale_date", filter.from)
      .lte("sale_date", filter.to)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (signal) pendingPeriodQuery = pendingPeriodQuery.abortSignal(signal);

    const chunkPromises = orderNumberChunks.map(async (chunk) => {
      let query = supabase
        .from("cashea_orders")
        .select(
          `*, deposit:cashea_deposits!cashea_orders_business_deposit_fkey(
          ${REPORT_ORIGIN},original_net_usd,expected_net_usd,report_adjustments,
          orders:cashea_orders!cashea_orders_business_deposit_fkey(count)
        )`,
        )
        .eq("business_id", businessId)
        .in("order_number", chunk)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      if (signal) query = query.abortSignal(signal);
      return readAllPages(query);
    });

    const [pendingInPeriod, ...matchedByOrderNumber] = await Promise.all([
      readAllPages(pendingPeriodQuery),
      ...chunkPromises,
    ]);

    const ordersById = new Map<string, CasheaOrder>();
    for (const order of pendingInPeriod) ordersById.set(order.id, order);
    for (const batch of matchedByOrderNumber) {
      for (const order of batch) ordersById.set(order.id, order);
    }

    return Array.from(ordersById.values());
  },

  getOrdersForCashClose: async (
    businessId: string,
    date: string,
    closedAt?: string,
    signal?: AbortSignal,
  ): Promise<CasheaCashCloseOrder[]> => {
    let query = supabase
      .schema("api")
      .rpc("get_cashea_orders_for_cash_close", {
        p_business_id: businessId,
        p_date: date,
        p_closed_at: closedAt ?? undefined,
      })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (signal) query = query.abortSignal(signal);

    const rows = await readAllPages({
      range: (from, to) => query.range(from, to).overrideTypes<ApiCashCloseOrderRow[], { merge: false }>(),
    });
    return rows.map(({ report_business_id, report_business_name, sale_lines, ...order }) => ({
      ...order,
      deposit: toReportOriginDeposit(report_business_id, report_business_name),
      sale: order.sale_id ? { transactions: sale_lines ?? [] } : null,
    }));
  },

  getOrderCounts: async (
    businessId: string,
    filters: Record<CasheaStatusFilter, CasheaOrdersFilter>,
    signal?: AbortSignal,
  ): Promise<CasheaOrderStatusCounts> => {
    const [pending, collected, voided, all] = await Promise.all([
      countOrders(businessId, filters.pending, signal),
      countOrders(businessId, filters.collected, signal),
      countOrders(businessId, filters.voided, signal),
      countOrders(businessId, filters.all, signal),
    ]);

    return { pending, collected, voided, all };
  },

  getCollectionStatus: async (
    businessId: string,
    range?: CalendarDateRange,
    signal?: AbortSignal,
  ): Promise<CasheaCollectionStatus[]> => {
    const { from, to } = normalizeCalendarDateRange(range);
    let query = supabase.schema("api").rpc("get_cashea_collection_status", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });
    if (signal) query = query.abortSignal(signal);

    return readAllPages(query.order("sale_date"));
  },

  getReceivableSummary: async (
    businessId: string,
    range?: CalendarDateRange,
    signal?: AbortSignal,
  ): Promise<CasheaReceivableSummary> => {
    const { from, to } = normalizeCalendarDateRange(range);
    let query = supabase.schema("api").rpc("get_cashea_receivable_summary", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.single();

    if (error) throw toServiceError(error);
    return data;
  },

  getSaleTotalUsd: async (businessId: string, saleId: string, signal?: AbortSignal): Promise<number> => {
    let query = supabase
      .schema("api")
      .from("sales")
      .select("total_usd")
      .eq("business_id", businessId)
      .eq("sale_id", saleId);
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.maybeSingle();
    if (error) throw toServiceError(error);
    if (data?.total_usd == null) throw new Error("No se encontró el total de la venta");
    return data.total_usd;
  },

  attachOrder: async (
    businessId: string,
    { requestId, saleId, order }: AttachCasheaOrderPayload,
  ): Promise<AttachedCasheaOrderReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("attach_cashea_order", {
        p_business_id: businessId,
        p_request_id: requestId,
        p_sale_id: saleId,
        p_cashea: order,
      })
      .single();

    if (error) throw toServiceError(error);
    return toAttachedCasheaOrderReceipt(data);
  },

  voidOrder: async (
    businessId: string,
    { requestId, orderId, reason, note }: CasheaOrderVoid,
  ): Promise<VoidedCasheaOrderReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("void_cashea_order", {
        p_business_id: businessId,
        p_request_id: requestId,
        p_order_id: orderId,
        p_reason: reason,
        p_note: note,
      })
      .single();

    if (error) throw toServiceError(error);
    return toVoidedCasheaOrderReceipt(data);
  },

  adjustOrder: async (
    businessId: string,
    { requestId, orderId, order, note }: CasheaOrderAdjustment,
  ): Promise<AdjustedCasheaOrderReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("adjust_cashea_order", {
        p_business_id: businessId,
        p_request_id: requestId,
        p_order_id: orderId,
        p_cashea: order,
        p_note: note,
      })
      .single();

    if (error) throw toServiceError(error);
    return toAdjustedCasheaOrderReceipt(data);
  },

  processReturn: async (
    businessId: string,
    payload: ProcessCasheaReturnPayload,
  ): Promise<ProcessCasheaReturnResult> => {
    const { data, error } = await supabase.rpc("process_cashea_return", {
      p_business_id: businessId,
      p_order_id: payload.orderId,
      p_mode: payload.mode,
      p_returned_items: payload.returnedItems as Json,
      p_exchange_rate: payload.exchangeRate,
      p_note: payload.note,
      p_new_items: (payload.newItems ?? undefined) as Json | undefined,
      p_new_cashea: (payload.newCashea ?? undefined) as Json | undefined,
      p_use_order_total_credit: payload.useOrderTotalCredit ?? false,
    });

    if (error) throw toServiceError(error);
    return data as ProcessCasheaReturnResult;
  },

  getDeposit: async (businessId: string, depositId: string, signal?: AbortSignal): Promise<CasheaDepositWithOrders> => {
    let query = supabase
      .from("cashea_deposits")
      .select("*, cashea_orders!cashea_orders_business_deposit_fkey(order_number)")
      .eq("business_id", businessId)
      .eq("id", depositId);
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.single();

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

  registerDepositsAcrossBusinesses: async (
    payload: CasheaDepositsAcrossBusinessesInput,
  ): Promise<CasheaDepositAcrossBusinessesResult[]> => {
    const args = {
      p_report_business_id: payload.reportBusinessId,
      p_entries: payload.entries.map((entry) => ({
        business_id: entry.businessId,
        order_ids: entry.orderIds,
        received_ves: entry.receivedVes,
        ...(payload.adjustments && { original_net_usd: entry.originalNetUsd, adjustments: entry.adjustments }),
      })) as Json,
      p_total_received_ves: payload.totalReceivedVes,
      p_deposit_date: payload.depositDate,
      p_applied_rate: payload.appliedRate ?? undefined,
      p_reference: payload.reference ?? undefined,
    };
    const { data, error } = payload.adjustments
      ? await supabase.rpc("register_adjusted_cashea_deposits", {
          ...args,
          p_adjustments: payload.adjustments,
          p_note: payload.adjustmentNote,
        })
      : await supabase.rpc("register_cashea_deposits_across_businesses", args);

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

  getSettings: async (businessId: string, signal?: AbortSignal): Promise<CasheaSettings> => {
    let query = supabase.schema("api").rpc("get_cashea_settings", { p_business_id: businessId });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.single();

    if (error) throw toServiceError(error);
    return {
      serviceFeePct: data.service_fee_pct,
      advanceFeePct: data.advance_fee_pct,
      ivaPct: data.iva_pct,
      islrPct: data.islr_pct,
    };
  },

  updateSettings: async (
    businessId: string,
    { serviceFeePct, advanceFeePct, ivaPct, islrPct, applyToPending }: CasheaSettingsUpdate,
  ): Promise<number> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("update_cashea_settings", {
        p_business_id: businessId,
        p_service_fee_pct: serviceFeePct,
        p_advance_fee_pct: advanceFeePct,
        p_iva_pct: ivaPct,
        p_islr_pct: islrPct,
        p_apply_to_pending: applyToPending,
      })
      .single();

    if (error) throw toServiceError(error);
    return data.recalculated_count;
  },
};
