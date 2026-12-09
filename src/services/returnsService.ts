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
import { readAllPages } from "./readAllPages";

const RETURN_WITH_RELATIONS_SELECT =
  "*, users(fullname), return_items(*, products(code, description)), transactions(*, products(code, description))" as const;

export type ReturnsFilter = CalendarDateRange & { type?: Return["type"]; closedAt?: string };

export const returnsService = {
  getAll: async (
    businessId: string,
    { from, to, type, closedAt }: ReturnsFilter = {},
  ): Promise<ReturnWithRelations[]> => {
    let query = supabase
      .from("returns")
      .select(RETURN_WITH_RELATIONS_SELECT)
      .eq("business_id", businessId)
      .order("created_at", { ascending: false });

    const normalized = normalizeCalendarDateRange({ from, to });
    if (type) query = query.eq("type", type);
    if (normalized.from || normalized.to) {
      if (normalized.from) query = query.gte("date", normalized.from);
      if (normalized.to) query = query.lte("date", normalized.to);
      if (closedAt && getSingleCalendarDate(normalized)) {
        query = query.lte("created_at", closedAt);
      }
      return readAllPages(query.order("id"));
    }

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    query = query.gte("date", formatDateForBackend(cutoff));
    const { data, error } = await query;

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

    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data;
  },
};
