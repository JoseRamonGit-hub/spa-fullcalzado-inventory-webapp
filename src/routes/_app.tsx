import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/app-layout";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { accessibleBusinessesQueryOptions } from "@/features/business/hooks/useBusinessQueries";
import { exchangeRateQueryOptions } from "@/features/exchange-rates/hooks/useExchangeRateQueries";
import { queryClient } from "@/lib/queryClient";
import { can } from "@/features/auth/permissions";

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
