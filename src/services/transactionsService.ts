import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./readAllPages";
import type {
  CalendarDateRange,
  ProcessSalePayload,
  SalesSummaryMetrics,
  TransactionWithRelations,
} from "@/types/index";
import type { Json } from "@/types/supabase";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

const TRANSACTION_SELECT =
  "*, products(code, description), users(fullname), sales(cashea_orders(id, order_number, status, void_reason))" as const;

export type TransactionsFilter = CalendarDateRange & { saleId?: string };

export const transactionsService = {
  getSaleLines: async (businessId: string, saleId: string, signal: AbortSignal) => {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, product_id, quantity, price_usd, products(code, description)")
      .eq("business_id", businessId)
      .eq("sale_id", saleId)
      .order("created_at")
      .order("id")
      .abortSignal(signal);

    if (error) throw toServiceError(error);
    return data;
  },

  getAll: async (businessId: string, filter?: TransactionsFilter): Promise<TransactionWithRelations[]> => {
    let query = supabase
      .from("transactions")
      .select(TRANSACTION_SELECT)
      .eq("business_id", businessId)
      .order("created_at", { ascending: false });

    if (filter?.saleId) return readAllPages(query.eq("sale_id", filter.saleId).order("id"));

    const { from, to } = normalizeCalendarDateRange(filter);
    if (from || to) {
      if (from) query = query.gte("date", from);
      if (to) query = query.lte("date", to);
    } else {
      query = query.eq("date", formatDateForBackend(new Date()));
    }

    return readAllPages(query.order("id"));
  },

  getSummary: async (businessId: string, range?: CalendarDateRange): Promise<SalesSummaryMetrics> => {
    const { from, to } = normalizeCalendarDateRange(range);
    const { data, error } = await supabase.rpc("get_sales_summary", {
      p_business_id: businessId,
      p_from: from,
      p_to: to,
    });

    if (error) throw toServiceError(error);

    const summary = data?.[0];
    if (!summary) throw new Error("No se pudo obtener el resumen de ventas");

    return {
      salesCount: summary.sales_count,
      netUsd: summary.net_usd,
      netVes: summary.net_ves,
    };
  },

  /** Registra la Venta; con `p_cashea` la registra como Venta Cashea junto con su Orden Cashea. */
  createSale: async (businessId: string, payload: ProcessSalePayload): Promise<void> => {
    const saleArgs = {
      p_business_id: businessId,
      p_items: payload.p_items as Json,
      p_exchange_rate: payload.p_exchange_rate,
    };

    const { error } = payload.p_cashea
      ? await supabase.rpc("create_cashea_sale", { ...saleArgs, p_cashea: payload.p_cashea })
      : await supabase.rpc("create_sale", saleArgs);

    if (error) throw toServiceError(error);
  },
};
