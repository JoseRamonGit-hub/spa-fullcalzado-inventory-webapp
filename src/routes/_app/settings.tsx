import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/features/settings/page";
import { casheaSettingsQueryOptions } from "@/features/cashea/hooks/useCasheaQueries";
import { exchangeRateHistoryQueryOptions } from "@/features/exchange-rates/hooks/useExchangeRateQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";

export const Route = createFileRoute("/_app/settings")({
  loader: () => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    void queryClient.prefetchQuery(exchangeRateHistoryQueryOptions(businessId));
    void queryClient.prefetchQuery(casheaSettingsQueryOptions(businessId));
  },
  component: SettingsPage,
});
