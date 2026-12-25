import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type { Business } from "@/types";

export const businessesService = {
  getAccessible: async (signal?: AbortSignal): Promise<Business[]> => {
    let query = supabase
      .schema("api")
      .from("accessible_businesses")
      .select("id,name,slug,is_active,created_at,updated_at")
      .order("name", { ascending: true });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<Business[]>();

    if (error) throw toServiceError(error);
    return data;
  },
};
