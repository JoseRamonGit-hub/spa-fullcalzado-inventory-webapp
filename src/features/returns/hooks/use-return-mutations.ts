import { useMutation, useQueryClient } from "@tanstack/react-query";
import { returnsService } from "@/services/returns-service";
import { returnKeys } from "./use-return-queries";
import { productKeys } from "@/features/inventory";
import { transactionKeys } from "@/features/transactions";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";
import { casheaKeys } from "@/features/cashea";
import type { ProcessReturnPayload } from "@/types";
import { activeBusinessMutationOptions } from "@/features/business";
import { dashboardKeys } from "@/features/dashboard";

export function useCreateReturn() {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions((businessId, payload: ProcessReturnPayload) =>
      returnsService.processReturn(businessId, payload),
    ),
    onSuccess: (_, __, { businessId }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: returnKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
      queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
      queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
    },
  });
}
