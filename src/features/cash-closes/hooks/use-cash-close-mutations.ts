import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cashClosesService } from "@/services/cash-closes-service";
import { transactionKeys } from "@/features/transactions";
import { cashCloseKeys } from "./use-cash-close-queries";
import { activeBusinessMutationOptions } from "@/features/business";

export function useGenerateCashClose() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId) => cashClosesService.generateDailyCashClose(businessId)),
    onSuccess: (_, __, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: cashCloseKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
    },
  });
}
