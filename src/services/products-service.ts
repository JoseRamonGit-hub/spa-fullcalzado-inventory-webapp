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
  UpdateProductCatalogPayload,
} from "@/types";
import { getSingleCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { readAllPages } from "./read-all-pages";

const ALL_MATCHING_PRODUCTS_LIMIT = 2_147_483_647;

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
    const singleDate = getSingleCalendarDate(normalized);

    if (stockStatus) {
      const alerts = supabase.rpc("get_product_stock_alerts", {
        p_business_id: businessId,
        p_alert_type: stockStatus,
        p_limit: ALL_MATCHING_PRODUCTS_LIMIT,
        p_created_date: singleDate,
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
    const [productResult, activityResult, saleResult, stagnationResult] = await Promise.all([
      supabase.from("products").select("*").eq("business_id", businessId).eq("id", productId).maybeSingle(),
      supabase
        .from("inventory_movements")
        .select("*")
        .eq("business_id", businessId)
        .eq("product_id", productId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("inventory_movements")
        .select("*")
        .eq("business_id", businessId)
        .eq("product_id", productId)
        .eq("type", "exit")
        .is("return_id", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.rpc("get_product_stagnation", { p_business_id: businessId, p_product_id: productId }).maybeSingle(),
    ]);

    if (productResult.error) throw toServiceError(productResult.error);
    if (!productResult.data) return null;
    if (activityResult.error) throw toServiceError(activityResult.error);
    if (saleResult.error) throw toServiceError(saleResult.error);
    if (stagnationResult.error) throw toServiceError(stagnationResult.error);
    return {
      product: productResult.data,
      lastActivity: activityResult.data,
      lastSale: saleResult.data,
      stagnantSince: stagnationResult.data?.stagnant_since ?? null,
      stagnantDays: stagnationResult.data?.stagnant_days ?? null,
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

  updateCatalog: async (businessId: string, payload: UpdateProductCatalogPayload): Promise<void> => {
    const { error } = await supabase.rpc("edit_product", {
      p_business_id: businessId,
      ...payload,
    });
    if (error) throw toServiceError(error);
  },

  adjustStock: async (businessId: string, payload: AdjustProductStockPayload): Promise<void> => {
    const { error } = await supabase.rpc("adjust_product_stock", {
      p_business_id: businessId,
      ...payload,
    });
    if (error) throw toServiceError(error);
  },

  toggleActive: async (businessId: string, id: string, active: boolean): Promise<void> => {
    const { error } = await supabase.rpc("set_product_active", {
      p_business_id: businessId,
      p_product_id: id,
      p_active: active,
    });
    if (error) throw toServiceError(error);
  },
};
