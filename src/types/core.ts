import type { Database, Tables, TablesInsert, TablesUpdate } from "./supabase";

export type User = Tables<"users">;
type AccessibleBusinessRow = Tables<{ schema: "api" }, "accessible_businesses">;
// The view projects NOT NULL columns, but Postgres reports all view columns as nullable.
export type Business = { [Field in keyof AccessibleBusinessRow]: NonNullable<AccessibleBusinessRow[Field]> };
export type UserBusinessAccess = Tables<"user_business_access">;
export type ExchangeRate = Tables<"exchange_rates">;
export type AppSettings = Tables<"app_settings">;

export type CalendarDateRange = {
  from?: string;
  to?: string;
};

export type ExchangeRateInsert = TablesInsert<"exchange_rates">;
export type ExchangeRateCreateInput = Omit<ExchangeRateInsert, "business_id">;
export type ExchangeRateUpdate = TablesUpdate<"exchange_rates">;

export type UserRole = User["role"];
export type Permission = Database["public"]["Enums"]["app_permission"];
export type SessionUser = User & { permissions: Permission[]; businessIds: string[] };

type ManagedUserRow = Database["api"]["Functions"]["list_managed_users"]["Returns"][number];
export type ManagedUser = Omit<ManagedUserRow, "created_at" | "updated_at"> & {
  created_at: string | null;
  updated_at: string | null;
};

export type CreateUserInput = {
  email: string;
  password: string;
  fullname: string;
  role: UserRole;
  business_ids: string[];
  default_business_id: string;
};

export type UpdateUserInput = {
  id: string;
  fullname: string;
  role: UserRole;
  is_active: boolean;
  business_ids: string[];
  default_business_id: string;
};
