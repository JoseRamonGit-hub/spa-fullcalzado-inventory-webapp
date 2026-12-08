import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/app-layout";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { accessibleBusinessesQueryOptions, businessKeys } from "@/features/business/hooks/useBusinessQueries";
import { exchangeRateQueryOptions } from "@/features/exchange-rates/hooks/useExchangeRateQueries";
import { queryClient } from "@/lib/queryClient";
import type { Business } from "@/types";

export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ location }) => {
    const user = useAuthStore.getState().user;
    if (!user) {
      throw redirect({
        to: "/login",
        search: location.pathname === "/dashboard" ? {} : { redirect: location.href },
      });
    }

    const cachedBusinesses = queryClient.getQueryData<Business[]>(businessKeys.accessible(user.id));
    if (cachedBusinesses) {
      useBusinessStore.getState().syncBusinessContext(user, cachedBusinesses);
    } else {
      const preferredBusinessId = useBusinessStore.getState().hydratePreferredBusiness(user);
      if (preferredBusinessId) {
        void queryClient
          .ensureQueryData(accessibleBusinessesQueryOptions(user.id))
          .then((businesses) => {
            const latestUser = useAuthStore.getState().user;
            if (latestUser?.id === user.id) {
              useBusinessStore.getState().syncBusinessContext(latestUser, businesses);
            }
          })
          .catch(() => {});
      } else {
        try {
          const businesses = await queryClient.ensureQueryData(accessibleBusinessesQueryOptions(user.id));
          const latestUser = useAuthStore.getState().user;
          if (latestUser?.id === user.id) {
            useBusinessStore.getState().syncBusinessContext(latestUser, businesses);
          }
        } catch {
          return;
        }
      }
    }

    const activeBusinessId = useBusinessStore.getState().activeBusinessId;
    if (activeBusinessId) {
      void queryClient.prefetchQuery(exchangeRateQueryOptions(activeBusinessId));
    }
  },
  component: AppLayout,
});
