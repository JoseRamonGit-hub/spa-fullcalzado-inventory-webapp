import { createRootRoute } from "@tanstack/react-router";
import { RootLayout } from "@/components/layout/root-layout";
import { authService } from "@/services/authService";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { accessibleBusinessesQueryOptions } from "@/features/business/hooks/useBusinessQueries";
import { queryClient } from "@/lib/queryClient";

let authBootstrapPromise: Promise<void> | null = null;
let revalidatedEpoch: number | null = null;
let needsBackgroundRevalidation = false;
let sessionExpiredHandler: (() => void) | null = null;

export function registerSessionExpiredHandler(handler: () => void) {
  sessionExpiredHandler = handler;
}

export function resetAuthBootstrapState() {
  revalidatedEpoch = null;
  needsBackgroundRevalidation = false;
}

function revalidateSessionInBackground(expectedUserId: string, expectedEpoch: number) {
  if (revalidatedEpoch === expectedEpoch) return;
  revalidatedEpoch = expectedEpoch;
  needsBackgroundRevalidation = false;

  void (async () => {
    const { setAuth, clearAuth } = useAuthStore.getState();

    try {
      const profile = await authService.getAuthenticatedProfile();
      const currentAuth = useAuthStore.getState();
      if (currentAuth.sessionEpoch !== expectedEpoch || currentAuth.user?.id !== expectedUserId) return;

      if (profile) {
        setAuth(profile);
      } else {
        await authService.logout();
        const postLogoutAuth = useAuthStore.getState();
        if (postLogoutAuth.sessionEpoch === expectedEpoch && postLogoutAuth.user?.id === expectedUserId) {
          clearAuth();
          useBusinessStore.getState().clear();
          queryClient.clear();
          revalidatedEpoch = null;
          sessionExpiredHandler?.();
        }
      }
    } catch (error) {
      if (useAuthStore.getState().sessionEpoch === expectedEpoch && revalidatedEpoch === expectedEpoch) {
        revalidatedEpoch = null;
        needsBackgroundRevalidation = true;
      }
      console.warn("Autenticación en segundo plano falló (offline)", error);
    }
  })();
}

function bootstrapAuth() {
  if (authBootstrapPromise) {
    if (needsBackgroundRevalidation) {
      const { user, sessionEpoch } = useAuthStore.getState();
      if (user) {
        revalidateSessionInBackground(user.id, sessionEpoch);
      } else {
        needsBackgroundRevalidation = false;
      }
    }
    return authBootstrapPromise;
  }

  authBootstrapPromise = (async () => {
    const { user: persistedUser, sessionEpoch, setAuth, clearAuth } = useAuthStore.getState();

    if (persistedUser) {
      const localUserId = await authService.getLocalSessionUserId();
      if (!localUserId) {
        clearAuth();
        useBusinessStore.getState().clear();
        return;
      }

      if (localUserId === persistedUser.id) {
        void queryClient.prefetchQuery(accessibleBusinessesQueryOptions(persistedUser.id));
        revalidateSessionInBackground(persistedUser.id, sessionEpoch);
        return;
      }
    }

    try {
      const profile = await authService.getAuthenticatedProfile();
      if (profile) {
        setAuth(profile);
        void queryClient.prefetchQuery(accessibleBusinessesQueryOptions(profile.id));
      } else {
        clearAuth();
        useBusinessStore.getState().clear();
      }
    } catch (error) {
      authBootstrapPromise = null;
      console.warn("Autenticación en segundo plano falló (offline)", error);
    }
  })();

  return authBootstrapPromise;
}

export const Route = createRootRoute({
  beforeLoad: bootstrapAuth,
  component: RootLayout,
});
