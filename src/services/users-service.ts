import { supabase } from "@/lib/supabase";
import { toServiceError } from "@/lib/errors";
import type { CreateUserInput, ManagedUser, UpdateUserInput } from "@/types";

const hiddenManagedUserEmails = new Set(["andersonegoistisch@gmail.com"]);

function isVisibleManagedUser(user: Pick<ManagedUser, "email">) {
  return !hiddenManagedUserEmails.has(user.email.trim().toLowerCase());
}

async function getFunctionErrorMessage(error: unknown) {
  const context = error instanceof Error && "context" in error ? error.context : null;

  if (context instanceof Response) {
    const body = await context
      .clone()
      .json()
      .catch(() => null);

    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
      return body.error;
    }

    if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
      return body.message;
    }
  }

  return error instanceof Error ? error.message : "No se pudo completar la operación.";
}

export const usersService = {
  getManagedUsers: async (): Promise<ManagedUser[]> => {
    const { data, error } = await supabase.schema("api").rpc("list_managed_users");

    if (error) throw toServiceError(error);

    return data.filter(isVisibleManagedUser);
  },

  createUser: async (input: CreateUserInput): Promise<ManagedUser> => {
    const { data, error } = await supabase.functions.invoke<ManagedUser>("admin-create-user", {
      body: input,
    });

    if (error) throw new Error(await getFunctionErrorMessage(error));
    if (!data) throw new Error("No se pudo crear el usuario.");

    return data;
  },

  updateUser: async (input: UpdateUserInput): Promise<ManagedUser> => {
    const { data, error } = await supabase
      .schema("api")
      .rpc("update_user", {
        p_user_id: input.id,
        p_fullname: input.fullname,
        p_role: input.role,
        p_is_active: input.is_active,
        p_business_ids: input.business_ids,
        p_default_business_id: input.default_business_id,
      })
      .single();

    if (error) throw toServiceError(error);

    return data;
  },
};
