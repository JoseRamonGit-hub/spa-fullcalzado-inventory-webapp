import type { User } from "./core";
import type { Database, Tables, TablesUpdate } from "./supabase";

export type Product = Tables<"products">;
type EntryProductRow = Omit<Tables<{ schema: "api" }, "entry_products">, "business_id" | "created_at">;
// The view projects NOT NULL columns, but Postgres reports all view columns as nullable.
export type EntryProduct = { [Field in keyof EntryProductRow]: NonNullable<EntryProductRow[Field]> };
export type InventoryProduct = Product & {
  stagnantSince: string | null;
  stagnantDays: number | null;
};
export type InventoryMovement = Tables<"inventory_movements">;

type EntryReceiptRow = Database["api"]["Functions"]["confirm_inventory_entry"]["Returns"][number];
type EntryDetailRow = Database["api"]["Functions"]["get_inventory_entry"]["Returns"][number];

type EntryLine = {
  movement_id: string;
  product_id: string;
  code: string;
  description: string;
  price_usd: number;
  quantity: number;
};

export type InventoryEntryReceipt = Omit<EntryReceiptRow, "lines"> & {
  lines: EntryLine[];
};

export type InventoryEntryDetail = Omit<EntryDetailRow, "entry_id" | "lines"> & {
  entry_id: string | null;
  lines: (Omit<EntryLine, "price_usd"> & { price_usd: number | null })[];
};

export type EntryCatalogEdit = Partial<Pick<EntryLine, "description" | "price_usd">>;

export type ConfirmInventoryEntryPayload = {
  businessId: string;
  requestId: string;
  lines: (
    | { product_id: string; quantity: number; catalog_edit?: EntryCatalogEdit }
    | { code: string; description: string; price_usd: number; quantity: number }
  )[];
};

export type ProductUpdate = TablesUpdate<"products">;
export type InventoryMovementUpdate = TablesUpdate<"inventory_movements">;

type MovementCasheaOrder = Pick<Tables<"cashea_orders">, "id" | "order_number" | "status" | "void_reason">;

export type InventoryMovementWithRelations = InventoryMovement & {
  products: Pick<Product, "code" | "description">;
  users: Pick<User, "fullname">;
  sales?: {
    cashea_orders: MovementCasheaOrder[];
    replacement_returns: { id: string }[];
  } | null;
  returns?: {
    origin_cashea_order: MovementCasheaOrder | null;
    origin_sale: { cashea_orders: MovementCasheaOrder[] } | null;
  } | null;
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
  is_replacement_exit: boolean;
  cashea_order_id: string | null;
  cashea_order_number: string | null;
  cashea_order_status: Database["public"]["Enums"]["cashea_order_status"] | null;
  cashea_order_void_reason: Database["public"]["Enums"]["cashea_void_reason"] | null;
};

export type ProductHistoryRange = {
  startDate?: string;
  endDate?: string;
  showAll: boolean;
};

export type UpdateProductCatalogPayload = Database["api"]["Functions"]["edit_product"]["Args"];
export type SetProductActivePayload = Database["api"]["Functions"]["set_product_active"]["Args"];

export type AdjustProductStockPayload = {
  p_product_id: string;
  p_expected_stock: number;
  p_new_stock: number;
  p_reason: string;
};
