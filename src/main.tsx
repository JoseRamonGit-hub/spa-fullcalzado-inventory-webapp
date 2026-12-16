import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { clearSession, refreshAccess } from "@/features/auth/refreshAccess";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { queryClient } from "@/lib/queryClient";

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
});

async function revalidateAccess(userId?: string) {
  if (await refreshAccess({ userId })) await router.invalidate();
}

function handleFocus() {
  void revalidateAccess();
}

window.addEventListener("focus", handleFocus);

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const {
  data: { subscription: authSubscription },
} = supabase.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT") {
    const expired = !!useAuthStore.getState().user;
    clearSession();
    if (expired) {
      void router.navigate({
        to: "/login",
        search: { reason: "expired", redirect: router.state.location.href },
        replace: true,
      });
    }
  }

  if ((event === "TOKEN_REFRESHED" || event === "SIGNED_IN") && session) {
    void revalidateAccess(session.user.id);
  }
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener("focus", handleFocus);
    authSubscription.unsubscribe();
  });
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
