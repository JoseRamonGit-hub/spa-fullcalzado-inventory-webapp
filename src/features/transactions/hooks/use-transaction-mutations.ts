import { useMutation, useQueryClient } from "@tanstack/react-query";
import { transactionsService } from "@/services/transactions-service";
import { transactionKeys } from "./use-transaction-queries";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";
import type { ProcessSalePayload } from "@/types";
import { activeBusinessMutationOptions } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";
import { casheaKeys } from "@/features/cashea";

export function useCreateSale() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, payload: ProcessSalePayload) =>
      transactionsService.createSale(businessId, payload),
    ),
    onSuccess: (_, __, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
    },
  });
}
