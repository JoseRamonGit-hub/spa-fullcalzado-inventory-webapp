import type { User } from "./core";
import type { Tables, TablesInsert, TablesUpdate } from "./supabase";

export type Product = Tables<"products">;
export type InventoryProduct = Product & {
  stagnantSince: string | null;
  stagnantDays: number | null;
};
export type InventoryMovement = Tables<"inventory_movements">;

export type ProductInsert = TablesInsert<"products">;
export type InventoryMovementInsert = TablesInsert<"inventory_movements">;

export type ProductCreateInput = Omit<ProductInsert, "business_id">;
export type InventoryMovementCreateInput = Omit<InventoryMovementInsert, "business_id">;

export type ProductUpdate = TablesUpdate<"products">;
export type InventoryMovementUpdate = TablesUpdate<"inventory_movements">;

export type InventoryMovementWithRelations = InventoryMovement & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
};

export type ProductDetail = {
  product: Product;
  lastActivity: InventoryMovement | null;
  lastSale: InventoryMovement | null;
  stagnantSince: string | null;
  stagnantDays: number | null;
};

export type ProductHistoryEvent = InventoryMovement & {
  user_fullname: string;
};

export type ProductHistoryRange = {
  startDate?: string;
  endDate?: string;
  showAll: boolean;
};

export type UpdateProductCatalogPayload = {
  p_product_id: string;
  p_code: string;
  p_description: string;
  p_price_usd: number;
};

export type AdjustProductStockPayload = {
  p_product_id: string;
  p_expected_stock: number;
  p_new_stock: number;
  p_reason: string;
};
