import { createRootRoute } from "@tanstack/react-router";
import { RootLayout } from "@/components/layout/root-layout";
import { authService } from "@/services/authService";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { accessibleBusinessesQueryOptions } from "@/features/business/hooks/useBusinessQueries";
import { queryClient } from "@/lib/queryClient";

let authBootstrapPromise: Promise<void> | null = null;
let backgroundRevalidationStarted = false;

function revalidateSessionInBackground(expectedUserId: string) {
  if (backgroundRevalidationStarted) return;
  backgroundRevalidationStarted = true;

  void (async () => {
    const { setAuth, clearAuth } = useAuthStore.getState();

    try {
      const profile = await authService.getAuthenticatedProfile();
      if (useAuthStore.getState().user?.id !== expectedUserId) return;

      if (profile) {
        setAuth(profile);
      } else {
        await authService.logout();
        if (useAuthStore.getState().user?.id === expectedUserId) {
          clearAuth();
          useBusinessStore.getState().clear();
          queryClient.clear();
        }
      }
    } catch (error) {
      console.warn("Autenticación en segundo plano falló (offline)", error);
    }
  })();
}

function bootstrapAuth() {
  if (authBootstrapPromise) return authBootstrapPromise;

  authBootstrapPromise = (async () => {
    const { user: persistedUser, setAuth, clearAuth } = useAuthStore.getState();

    if (persistedUser) {
      const localUserId = await authService.getLocalSessionUserId();
      if (!localUserId) {
        clearAuth();
        useBusinessStore.getState().clear();
        return;
      }

      if (localUserId === persistedUser.id) {
        void queryClient.prefetchQuery(accessibleBusinessesQueryOptions(persistedUser.id));
        revalidateSessionInBackground(persistedUser.id);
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
      console.warn("Autenticación en segundo plano falló (offline)", error);
    }
  })();

  return authBootstrapPromise;
}

export const Route = createRootRoute({
  beforeLoad: bootstrapAuth,
  component: RootLayout,
});
