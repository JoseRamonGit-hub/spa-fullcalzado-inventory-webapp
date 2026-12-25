import { transactionsService } from "@/services/transactions-service";
import { transactionKeys } from "./use-transaction-queries";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";
import { useBusinessMutation } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";
import { casheaKeys } from "@/features/cashea";

export function useCreateSale() {
  return useBusinessMutation(transactionsService.createSale, (queryClient, businessId) => {
    queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
    queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
    queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
    queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
    queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
  });
}
