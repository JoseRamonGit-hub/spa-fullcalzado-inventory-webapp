import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type {
  EntryProduct,
  ConfirmInventoryEntryPayload,
  InventoryEntryReceipt,
  AdjustProductStockPayload,
  CalendarDateRange,
  InventoryProduct,
  ProductDetail,
  ProductStockAlertType,
  SetProductActivePayload,
  UpdateProductCatalogPayload,
} from "@/types";
import { normalizeCalendarDateRange } from "@/utils/formatters";
import { readAllPages } from "./read-all-pages";

export const productsService = {
  getEntryProducts: (businessId: string): Promise<EntryProduct[]> => {
    const query = supabase
      .schema("api")
      .from("entry_products")
      .select("id,code,description,price_usd,stock,active")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    return readAllPages({ range: (from, to) => query.range(from, to).overrideTypes<EntryProduct[]>() });
  },

  getAll: async (
    businessId: string,
    range?: CalendarDateRange,
    stockStatus?: ProductStockAlertType,
  ): Promise<InventoryProduct[]> => {
    const normalized = normalizeCalendarDateRange(range);
    const { from, to } = normalized;

    if (stockStatus) {
      const alerts = supabase.schema("api").rpc("get_product_stock_alerts", {
        p_business_id: businessId,
        p_alert_type: stockStatus,
      });

      const data = await readAllPages(alerts.order("alert_rank"));
      return data.map((product) => ({
        id: product.product_id,
        business_id: product.business_id,
        code: product.code,
        description: product.description,
        stock: product.stock,
        price_usd: product.price_usd,
        active: product.active,
        created_at: product.created_at,
        updated_at: product.updated_at,
        stagnantSince: product.stagnant_since,
        stagnantDays: product.stagnant_days,
      }));
    }

    let query = supabase
      .from("products")
      .select("*")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });

    if (from) {
      query = query.gte("created_at", `${from}T00:00:00-04:00`);
    }
    if (to) {
      query = query.lte("created_at", `${to}T23:59:59.999-04:00`);
    }

    const data = await readAllPages(query);
    return data.map((product) => ({ ...product, stagnantSince: null, stagnantDays: null }));
  },

  getDetail: async (businessId: string, productId: string): Promise<ProductDetail | null> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("get_product_stock_status", { p_business_id: businessId, p_product_id: productId })
      .maybeSingle();
    if (error) throw toServiceError(error);
    if (!data) return null;

    const { stagnant_since, stagnant_days, has_commercial_exit, is_low_stock, is_stagnant, last_sale_at, ...product } =
      data;
    return {
      product,
      stagnantSince: stagnant_since,
      stagnantDays: stagnant_days,
      lastSaleAt: last_sale_at,
      hasCommercialExit: has_commercial_exit,
      isLowStock: is_low_stock,
      isStagnant: is_stagnant,
    };
  },

  confirmEntry: async ({
    businessId,
    requestId,
    lines,
  }: ConfirmInventoryEntryPayload): Promise<InventoryEntryReceipt> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("confirm_inventory_entry", {
        p_business_id: businessId,
        p_request_id: requestId,
        p_lines: lines,
      })
      .single()
      .overrideTypes<InventoryEntryReceipt, { merge: false }>();
    if (error) throw toServiceError(error);
    return data;
  },

  updateCatalog: async (payload: UpdateProductCatalogPayload): Promise<void> => {
    const { error } = await supabase.schema("api").rpc("edit_product", payload);
    if (error) throw toServiceError(error);
  },

  adjustStock: async (payload: AdjustProductStockPayload) => {
    const { data, error } = await supabase.schema("api").rpc("adjust_product_stock", payload).single();
    if (error) throw toServiceError(error);
    return data;
  },

  toggleActive: async (payload: SetProductActivePayload): Promise<void> => {
    const { error } = await supabase.schema("api").rpc("set_product_active", payload);
    if (error) throw toServiceError(error);
  },
};
