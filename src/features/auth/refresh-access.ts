import type { AnyRouter } from "@tanstack/react-router";
import { useModalStore } from "@/components/modals/store/use-modal-store";
import { useBusinessStore, useBusinessTransitionStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";
import { authService } from "@/services/auth-service";
import { useAuthStore } from "./store/use-auth-store";

let latestRequest = 0;
let bootstrap: Promise<void> | undefined;

function clearScopedData() {
  useBusinessTransitionStore.getState().finishTransition();
  useModalStore.setState(useModalStore.getInitialState());
  queryClient.clear();
}

export function clearSession() {
  useAuthStore.getState().clearAuth();
  useBusinessStore.getState().clear();
  clearScopedData();
}

export function ensureSessionLoaded() {
  if (useAuthStore.getState().user) return Promise.resolve();

  bootstrap ??= (async () => {
    const { sessionEpoch } = useAuthStore.getState();
    try {
      const user = await authService.getAuthenticatedProfile();
      const current = useAuthStore.getState();
      if (current.sessionEpoch !== sessionEpoch) return;
      if (user) current.setAuth(user);
      else current.clearAuth();
    } catch {
      bootstrap = undefined;
    }
  })();

  return bootstrap;
}

type RefreshOptions = {
  userId?: string;
  afterAccountEdit?: boolean;
};

export async function refreshAccess({ userId, afterAccountEdit = false }: RefreshOptions = {}) {
  const { user } = useAuthStore.getState();
  const targetUserId = userId ?? user?.id;
  if (!targetUserId) return false;

  const switchingAccount = user !== null && targetUserId !== user.id;
  if (switchingAccount) clearSession();

  const { sessionEpoch } = useAuthStore.getState();
  const request = ++latestRequest;
  const profile = await authService.getProfile(targetUserId).catch(() => undefined);
  const current = useAuthStore.getState();
  if (current.sessionEpoch !== sessionEpoch || request !== latestRequest) return false;

  if (profile === undefined && !afterAccountEdit) return switchingAccount || !user;
  if (!profile) {
    clearSession();
    await authService.logout();
    return true;
  }

  current.setAuth(profile);
  if (useAuthStore.getState().sessionEpoch === sessionEpoch) return false;

  if (!switchingAccount) clearScopedData();
  useBusinessStore.getState().syncBusinessContext(profile, profile.businessIds);
  return true;
}

function isProtectedRoute(router: AnyRouter) {
  return router.state.location.pathname !== "/login" && router.state.matches.some((match) => match.routeId === "/_app");
}

export function startSessionSync(router: AnyRouter) {
  const revalidate = async (userId?: string) => {
    if (await refreshAccess({ userId })) await router.invalidate();
  };

  const onFocus = () => {
    if (useAuthStore.getState().user) {
      void revalidate();
      return;
    }
    void ensureSessionLoaded().then(() => {
      if (useAuthStore.getState().user) void router.invalidate();
    });
  };

  window.addEventListener("focus", onFocus);

  const subscription = authService.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      const shouldRedirect = !!useAuthStore.getState().user || isProtectedRoute(router);
      clearSession();
      if (shouldRedirect) {
        void router.navigate({
          to: "/login",
          search: { reason: "expired", redirect: router.state.location.href },
          replace: true,
        });
      }
      return;
    }

    if (!session) return;

    if (
      event === "TOKEN_REFRESHED" ||
      (event === "SIGNED_IN" && (useAuthStore.getState().user || isProtectedRoute(router)))
    ) {
      void revalidate(session.user.id);
    }
  });

  return () => {
    window.removeEventListener("focus", onFocus);
    subscription.unsubscribe();
  };
}
