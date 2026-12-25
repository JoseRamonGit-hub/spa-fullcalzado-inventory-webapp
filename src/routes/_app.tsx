import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/app-layout";
import { useAuthStore, can } from "@/features/auth";
import { useBusinessStore, accessibleBusinessesQueryOptions } from "@/features/business";
import { exchangeRateQueryOptions } from "@/features/exchange-rates";
import { queryClient } from "@/lib/query-client";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ location }) => {
    const user = useAuthStore.getState().user;
    if (!user) {
      throw redirect({
        to: "/login",
        search: location.pathname === "/dashboard" ? {} : { redirect: location.href },
      });
    }

    if (!can(user, "operations.use")) {
      useBusinessStore.getState().clear();
      if (location.pathname !== "/dashboard") throw redirect({ to: "/dashboard" });
      return;
    }

    useBusinessStore.getState().syncBusinessContext(user, user.businessIds);
    void queryClient.prefetchQuery(accessibleBusinessesQueryOptions(user.id));

    const activeBusinessId = useBusinessStore.getState().activeBusinessId;
    if (activeBusinessId) {
      void queryClient.prefetchQuery(exchangeRateQueryOptions(activeBusinessId));
    }
  },
  component: AppLayout,
});
