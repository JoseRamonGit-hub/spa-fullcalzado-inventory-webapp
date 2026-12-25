import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type { Business } from "@/types";

export const businessesService = {
  getAccessible: async (signal?: AbortSignal): Promise<Business[]> => {
    let query = supabase.schema("api").rpc("accessible_businesses").order("name", { ascending: true });
    if (signal) query = query.abortSignal(signal);

    const { data, error } = await query;

    if (error) throw toServiceError(error);
    return data;
  },
};
