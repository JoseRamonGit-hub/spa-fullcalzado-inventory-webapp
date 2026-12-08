import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/page";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { casheaSettingsQueryOptions } from "@/features/cashea/hooks/useCasheaQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";

export const Route = createFileRoute("/_app/settings")({
  loader: () => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    if (useAuthStore.getState().user?.role === "admin") {
      void queryClient.prefetchQuery(casheaSettingsQueryOptions(businessId));
    }
  },
  component: SettingsPage,
});
