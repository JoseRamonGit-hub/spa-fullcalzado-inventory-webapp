import { cashClosesService } from "@/services/cash-closes-service";
import { transactionKeys } from "@/features/transactions";
import { cashCloseKeys } from "./use-cash-close-queries";
import { useBusinessMutation } from "@/features/business";

export function useGenerateCashClose() {
  return useBusinessMutation(cashClosesService.generateDailyCashClose, (queryClient, businessId) => {
    queryClient.invalidateQueries({ queryKey: cashCloseKeys.business(businessId) });
    queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  });
}
