import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { authService } from "@/services/authService";

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const {
  data: { subscription: authSubscription },
} = supabase.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    const sessionExpired = useAuthStore.getState().user !== null;
    const { location } = router.state;

    useAuthStore.getState().clearAuth();
    useBusinessStore.getState().clear();
    queryClient.clear();

    router.navigate({
      to: "/login",
      search: sessionExpired ? { reason: "expired", redirect: location.href } : {},
      replace: true,
    });
    return;
  }

  if (event === "TOKEN_REFRESHED" && session?.user) {
    setTimeout(async () => {
      try {
        const profile = await authService.getProfile(session.user.id);

        if (profile) {
          useAuthStore.getState().setAuth(profile);
        }
      } catch {
        return;
      }
    }, 0);
  }
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => authSubscription.unsubscribe());
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
