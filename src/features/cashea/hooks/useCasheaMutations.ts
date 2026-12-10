import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { casheaService } from "@/services/casheaService";
import { returnsService } from "@/services/returnsService";
import { activeBusinessMutationOptions } from "@/features/business/utils/active-business-mutation";
import { cashCloseKeys } from "@/features/cash-closes/hooks/useCashCloseQueries";
import { dashboardKeys } from "@/features/dashboard/hooks/useDashboardMetrics";
import { productKeys } from "@/features/inventory/hooks/useProductQueries";
import { movementKeys } from "@/features/movements/hooks/useMovementQueries";
import { returnKeys } from "@/features/returns/hooks/useReturnQueries";
import { transactionKeys } from "@/features/transactions/hooks/useTransactionQueries";
import type { CasheaOrderInput, CasheaSettingsUpdate } from "@/types";
import { casheaKeys } from "./useCasheaQueries";

type AttachCasheaOrderVariables = {
  saleId: string;
  order: CasheaOrderInput;
};

type InvalidateCasheaMutation<TVariables> = (
  queryClient: QueryClient,
  businessId: string,
  variables: TVariables,
) => void;

function invalidateOrderLifecycle(queryClient: QueryClient, businessId: string) {
  queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
  queryClient.invalidateQueries({ queryKey: cashCloseKeys.unclosed(businessId) });
  queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
}

function invalidateCasheaReturn(queryClient: QueryClient, businessId: string) {
  queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: returnKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: cashCloseKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
}

function invalidateCasheaBusiness(queryClient: QueryClient, businessId: string) {
  queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
}

function invalidateCasheaSettings(queryClient: QueryClient, businessId: string, variables: CasheaSettingsUpdate) {
  if (variables.applyToPending) {
    queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
  } else {
    queryClient.invalidateQueries({ queryKey: casheaKeys.settings(businessId) });
  }
}

function useCasheaMutation<TVariables, TData>(
  mutationFn: (businessId: string, variables: TVariables) => Promise<TData>,
  onInvalidate: InvalidateCasheaMutation<TVariables>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions(mutationFn),
    onSuccess: (_, variables, { businessId }) => {
      onInvalidate(queryClient, businessId, variables);
    },
  });
}

export function useAttachCasheaOrder() {
  return useCasheaMutation(
    (businessId, { saleId, order }: AttachCasheaOrderVariables) => casheaService.attachOrder(businessId, saleId, order),
    invalidateOrderLifecycle,
  );
}

export function useVoidCasheaOrder() {
  return useCasheaMutation(casheaService.voidOrder, invalidateOrderLifecycle);
}

export function useAdjustCasheaOrder() {
  return useCasheaMutation(casheaService.adjustOrder, invalidateOrderLifecycle);
}

export function useProcessCasheaReturn() {
  return useCasheaMutation(casheaService.processReturn, invalidateCasheaReturn);
}

export function useProcessLiveCasheaReturn() {
  return useCasheaMutation(returnsService.processReturn, invalidateCasheaReturn);
}

export function useRegisterCasheaDeposit() {
  return useCasheaMutation(casheaService.registerDeposit, invalidateCasheaBusiness);
}

export function useRevertCasheaDeposit() {
  return useCasheaMutation(casheaService.revertDeposit, invalidateCasheaBusiness);
}

export function useUpdateCasheaSettings() {
  return useCasheaMutation(casheaService.updateSettings, invalidateCasheaSettings);
}
