import { can, useAuthStore } from "@/features/auth";
import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/page";
import { casheaSettingsQueryOptions } from "@/features/cashea";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";

export const Route = createFileRoute("/_app/settings")({
  loader: () => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    if (can(useAuthStore.getState().user, "cashea.configure")) {
      void queryClient.prefetchQuery(casheaSettingsQueryOptions(businessId));
    }
  },
  component: SettingsPage,
});
