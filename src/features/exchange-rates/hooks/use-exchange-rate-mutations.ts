import { exchangeRatesService } from "@/services/exchange-rates-service";
import { exchangeRateKeys } from "./use-exchange-rate-queries";
import { useBusinessMutation } from "@/features/business";

export function useUpdateExchangeRate() {
  return useBusinessMutation(exchangeRatesService.create, (queryClient, businessId) => {
    queryClient.invalidateQueries({ queryKey: exchangeRateKeys.business(businessId) });
  });
}
