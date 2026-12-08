import type { AuthError } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import type { User } from "@/types";

const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "Correo o contraseña incorrectos. Revisa los datos e inténtalo de nuevo.",
  email_not_confirmed: "Tu correo aún no está confirmado. Pide ayuda al administrador.",
  user_banned: "Tu acceso está suspendido. Habla con el administrador.",
  over_request_rate_limit: "Demasiados intentos seguidos. Espera un minuto antes de volver a intentarlo.",
};

const NETWORK_ERROR_MESSAGE = "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
const GENERIC_ERROR_MESSAGE = "No pudimos iniciar sesión. Inténtalo de nuevo en unos segundos.";

function getLoginErrorMessage(error: AuthError): string {
  if (error.code && error.code in LOGIN_ERROR_MESSAGES) return LOGIN_ERROR_MESSAGES[error.code];
  if (error.message === "Invalid login credentials") return LOGIN_ERROR_MESSAGES.invalid_credentials;
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return NETWORK_ERROR_MESSAGE;
  return GENERIC_ERROR_MESSAGE;
}

async function getProfile(userId: string): Promise<User | null> {
  const { data, error } = await supabase.from("users").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export const authService = {
  login: async (
    email: string,
    password: string,
  ): Promise<{ success: true; user: User } | { success: false; error: string }> => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error || !data.user) {
        return { success: false, error: error ? getLoginErrorMessage(error) : GENERIC_ERROR_MESSAGE };
      }

      const profile = await getProfile(data.user.id);

      if (!profile) {
        await supabase.auth.signOut({ scope: "local" });
        return { success: false, error: "Tu usuario no tiene un perfil activo. Habla con el administrador." };
      }

      return { success: true, user: profile };
    } catch {
      return { success: false, error: NETWORK_ERROR_MESSAGE };
    }
  },

  getProfile,

  logout: async (): Promise<void> => {
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  },

  getLocalSessionUserId: async (): Promise<string | null> => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    return session?.user?.id ?? null;
  },

  getAuthenticatedProfile: async (): Promise<User | null> => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) return null;

    const sessionUserId = session.user?.id;
    const [userResponse, prefetchedProfile] = await Promise.all([
      supabase.auth.getUser(),
      sessionUserId
        ? getProfile(sessionUserId).then(
            (profile) => ({ ok: true as const, profile }),
            () => ({ ok: false as const, profile: null }),
          )
        : Promise.resolve({ ok: false as const, profile: null }),
    ]);
    const {
      data: { user },
      error,
    } = userResponse;

    if (error) {
      if (error.status === 0 || error.message.includes("Failed to fetch")) {
        throw error;
      }
      return null;
    }

    if (!user) return null;

    if (sessionUserId === user.id && prefetchedProfile.ok) {
      return prefetchedProfile.profile;
    }

    return getProfile(user.id);
  },
};
