import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./read-all-pages";
import { withDocumentProduct } from "./document-product";
import type { CalendarDateRange, ProcessSalePayload, SalesSummaryMetrics, TransactionWithRelations } from "@/types";
import type { Json } from "@/types/supabase";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

const TRANSACTION_SELECT = `
  *,
  products(code, description),
  users(fullname),
  sales(
    cashea_orders(id, order_number, status, void_reason),
    replacement_returns:returns!returns_business_replacement_sale_fkey(id, date),
    origin_returns:returns!returns_business_origin_sale_fkey(id, date)
  )
` as const;

export type TransactionsFilter = CalendarDateRange & { saleId?: string };

export const transactionsService = {
  getSaleLines: async (businessId: string, saleId: string, signal: AbortSignal) => {
    const query = supabase
      .from("transactions")
      .select("id, product_id, quantity, price_usd, product_code, product_description, products(code, description)")
      .eq("business_id", businessId)
      .eq("sale_id", saleId)
      .order("created_at")
      .order("id")
      .abortSignal(signal);

    return (await readAllPages(query)).map(withDocumentProduct);
  },

  getAll: async (businessId: string, filter?: TransactionsFilter): Promise<TransactionWithRelations[]> => {
    let query = supabase
      .from("transactions")
      .select(TRANSACTION_SELECT)
      .eq("business_id", businessId)
      .order("created_at", { ascending: false });

    const { from, to } = normalizeCalendarDateRange(filter);
    if (filter?.saleId) {
      query = query.eq("sale_id", filter.saleId);
    } else if (from || to) {
      if (from) query = query.gte("date", from);
      if (to) query = query.lte("date", to);
    } else {
      query = query.eq("date", formatDateForBackend(new Date()));
    }

    return (await readAllPages(query.order("id"))).map(withDocumentProduct);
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
