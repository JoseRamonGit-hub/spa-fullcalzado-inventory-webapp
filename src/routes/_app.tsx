import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/app-layout";
import { useAuthStore, can } from "@/features/auth";
import { useBusinessStore, accessibleBusinessesQueryOptions } from "@/features/business";
import { exchangeRateQueryOptions } from "@/features/exchange-rates";
import { queryClient } from "@/lib/query-client";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ location }) => {
    const user = useAuthStore.getState().user;
    if (!user || !can(user, "operations.use")) {
      throw redirect({
        to: "/login",
        search: location.pathname === "/dashboard" ? {} : { redirect: location.href },
      });
    }

    const businessesQuery = accessibleBusinessesQueryOptions(user.id);
    const cachedBusinesses = queryClient.getQueryData(businessesQuery.queryKey);
    const accessibleBusinessIds = cachedBusinesses ? cachedBusinesses.map((business) => business.id) : user.businessIds;

    useBusinessStore.getState().syncBusinessContext(user, accessibleBusinessIds);
    void queryClient.prefetchQuery(businessesQuery);

    const activeBusinessId = useBusinessStore.getState().activeBusinessId;
    if (activeBusinessId) {
      void queryClient.prefetchQuery(exchangeRateQueryOptions(activeBusinessId));
    }
  },
  component: AppLayout,
});
