import type { QueryClient } from "@tanstack/react-query";
import { transactionsService } from "@/services/transactions-service";
import { transactionKeys } from "./use-transaction-queries";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { returnKeys } from "@/features/returns";
import { cashCloseKeys } from "@/features/cash-closes";
import { useBusinessMutation } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";
import { casheaKeys } from "@/features/cashea";

function invalidateSaleBusinessQueries(queryClient: QueryClient, businessId: string) {
  queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: returnKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
  queryClient.invalidateQueries({ queryKey: cashCloseKeys.unclosed(businessId) });
  queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
}

export function useConfirmSale() {
  return useBusinessMutation(transactionsService.confirmSale, invalidateSaleBusinessQueries);
}

export function useConfirmCasheaSale() {
  return useBusinessMutation(transactionsService.confirmCasheaSale, invalidateSaleBusinessQueries);
}
