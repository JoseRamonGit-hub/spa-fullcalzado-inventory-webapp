import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type {
  CalendarDateRange,
  InventoryMovementWithRelations,
  InventoryMovementCreateInput,
  ProductHistoryEvent,
  ProductHistoryRange,
} from "@/types/index";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

const MOVEMENT_SELECT = "*, products(code, description), users(fullname)" as const;

export const inventoryMovementsService = {
  getProductHistory: async (
    businessId: string,
    productId: string,
    range: ProductHistoryRange,
  ): Promise<ProductHistoryEvent[]> => {
    const { data, error } = await supabase.rpc("get_product_history", {
      p_business_id: businessId,
      p_product_id: productId,
      p_start_date: range.startDate,
      p_end_date: range.endDate,
      p_show_all: range.showAll,
    });

    if (error) throw toServiceError(error);
    return data;
  },

  getAll: async (businessId: string, range?: CalendarDateRange): Promise<InventoryMovementWithRelations[]> => {
    let query = supabase
      .from("inventory_movements")
      .select(MOVEMENT_SELECT)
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

    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data;
  },

  createMany: async (
    businessId: string,
    payloads: InventoryMovementCreateInput[],
  ): Promise<InventoryMovementWithRelations[]> => {
    const { data, error } = await supabase
      .from("inventory_movements")
      .insert(payloads.map((movement) => ({ ...movement, business_id: businessId })))
      .select(MOVEMENT_SELECT);

    if (error) throw toServiceError(error);
    return data;
  },
};
