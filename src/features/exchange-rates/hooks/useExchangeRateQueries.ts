import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { exchangeRatesService } from "@/services/exchangeRatesService";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";

export const exchangeRateKeys = {
  all: ["exchangeRate"] as const,
  business: (businessId: string | null) => [...exchangeRateKeys.all, businessId] as const,
  current: (businessId: string | null) => [...exchangeRateKeys.business(businessId), "current"] as const,
  history: (businessId: string | null) => [...exchangeRateKeys.business(businessId), "history"] as const,
};

export const exchangeRateQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: exchangeRateKeys.current(businessId),
    queryFn: businessId ? () => exchangeRatesService.getCurrent(businessId) : skipToken,
    staleTime: 5 * 60_000,
  });

export const exchangeRateHistoryQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: exchangeRateKeys.history(businessId),
    queryFn: businessId ? () => exchangeRatesService.getHistory(businessId) : skipToken,
    staleTime: 5 * 60_000,
  });

export function useExchangeRate() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(exchangeRateQueryOptions(businessId));
}

export function useExchangeRateHistory(options?: { enabled?: boolean }) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...exchangeRateHistoryQueryOptions(businessId),
    enabled: options?.enabled,
  });
}
