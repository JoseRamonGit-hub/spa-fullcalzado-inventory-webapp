import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import { readAllPages } from "./readAllPages";
import type { CalendarDateRange, ProcessSalePayload, TransactionWithRelations } from "@/types/index";
import type { Json } from "@/types/supabase";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

const TRANSACTION_SELECT =
  "*, products(code, description), users(fullname), sales(cashea_orders(id, order_number, status))" as const;

export const transactionsService = {
  getSaleLines: async (businessId: string, saleId: string, signal: AbortSignal) => {
    const { data, error } = await supabase
      .from("transactions")
      .select("id, quantity, products(code, description)")
      .eq("business_id", businessId)
      .eq("sale_id", saleId)
      .order("created_at")
      .order("id")
      .abortSignal(signal);

    if (error) throw toServiceError(error);
    return data;
  },

  getAll: async (businessId: string, range?: CalendarDateRange): Promise<TransactionWithRelations[]> => {
    let query = supabase
      .from("transactions")
      .select(TRANSACTION_SELECT)
      .eq("business_id", businessId)
      .order("created_at", { ascending: false });

    const { from, to } = normalizeCalendarDateRange(range);
    if (from || to) {
      if (from) query = query.gte("date", from);
      if (to) query = query.lte("date", to);
    } else {
      // Default: last 30 days
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      query = query.gte("date", formatDateForBackend(cutoff));
    }

    return readAllPages(query.order("id"));
  },

  getToday: async (businessId: string): Promise<TransactionWithRelations[]> => {
    const today = formatDateForBackend(new Date());

    const query = supabase
      .from("transactions")
      .select(TRANSACTION_SELECT)
      .eq("business_id", businessId)
      .eq("date", today)
      .order("time", { ascending: false });

    return readAllPages(query.order("id"));
  },

  /** Registra la Venta; con `p_cashea` la registra como Venta Cashea junto con su Orden Cashea. */
  createSale: async (businessId: string, payload: ProcessSalePayload): Promise<void> => {
    const saleArgs = {
      p_business_id: businessId,
      p_items: payload.p_items as Json,
      p_exchange_rate: payload.p_exchange_rate,
    };

    const { error } = payload.p_cashea
      ? await supabase.rpc("create_cashea_sale", { ...saleArgs, p_cashea: payload.p_cashea as Json })
      : await supabase.rpc("create_sale", saleArgs);

    if (error) throw toServiceError(error);
  },
};
