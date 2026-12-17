import { useMutation, useQueryClient } from "@tanstack/react-query";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { exchangeRateKeys } from "./use-exchange-rate-queries";
import type { ExchangeRateCreateInput } from "@/types";
import { activeBusinessMutationOptions } from "@/features/business";

export function useUpdateExchangeRate() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, payload: ExchangeRateCreateInput) =>
      exchangeRatesService.create(businessId, payload),
    ),
    onSuccess: (_, __, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: exchangeRateKeys.business(businessId) });
    },
  });
}
