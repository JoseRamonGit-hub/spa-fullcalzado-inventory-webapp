import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type { ExchangeRate, ExchangeRateCreateInput } from "@/types";
import type { Database } from "@/types/supabase";

type ApiExchangeRateViewRow = Database["api"]["Views"]["exchange_rates"]["Row"];

function toExchangeRate(row: ApiExchangeRateViewRow): ExchangeRate {
  if (!row.id || !row.business_id || row.rate === null || !row.source || !row.updated_at) {
    throw new Error("Respuesta inválida de tasa de cambio");
  }
  return {
    id: row.id,
    business_id: row.business_id,
    rate: row.rate,
    source: row.source,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

export const exchangeRatesService = {
  getCurrent: async (businessId: string): Promise<ExchangeRate | null> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("get_current_exchange_rate", { p_business_id: businessId })
      .maybeSingle();

    if (error) throw toServiceError(error);
    return data;
  },

  create: async (businessId: string, payload: ExchangeRateCreateInput): Promise<ExchangeRate> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("record_exchange_rate", {
        p_business_id: businessId,
        p_rate: payload.rate,
        p_source: payload.source ?? "manual",
      })
      .single();

    if (error) throw toServiceError(error);
    return data;
  },

  getHistory: async (businessId: string, limit = 15): Promise<ExchangeRate[]> => {
    const { data, error } = await supabase
      .schema("api")
      .from("exchange_rates")
      .select("id, business_id, rate, source, updated_by, updated_at")
      .eq("business_id", businessId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);

    if (error) throw toServiceError(error);
    return data.map(toExchangeRate);
  },
};
