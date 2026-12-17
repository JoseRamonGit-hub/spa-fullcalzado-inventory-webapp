import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import { activeBusinessMutationOptions } from "@/features/business";
import { cashCloseKeys } from "@/features/cash-closes";
import { dashboardKeys } from "@/features/dashboard";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { returnKeys } from "@/features/returns";
import { transactionKeys } from "@/features/transactions";
import type { CasheaDepositsAcrossBusinessesInput, CasheaOrderInput, CasheaSettingsUpdate } from "@/types";
import { casheaKeys } from "./use-cashea-queries";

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
  queryClient.invalidateQueries({ queryKey: returnKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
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
  queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: productKeys.business(businessId) });
  queryClient.invalidateQueries({ queryKey: movementKeys.business(businessId) });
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
  targetBusinessId?: string,
) {
  const queryClient = useQueryClient();

  return useMutation({
    ...(targetBusinessId
      ? {
          onMutate: () => ({ businessId: targetBusinessId }),
          mutationFn: (variables: TVariables) => mutationFn(targetBusinessId, variables),
        }
      : activeBusinessMutationOptions(mutationFn)),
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

export function useAdjustCasheaOrder(targetBusinessId?: string) {
  return useCasheaMutation(casheaService.adjustOrder, invalidateOrderLifecycle, targetBusinessId);
}

export function useProcessCasheaReturn() {
  return useCasheaMutation(casheaService.processReturn, invalidateCasheaReturn);
}

export function useProcessLiveCasheaReturn() {
  return useCasheaMutation(returnsService.processReturn, invalidateCasheaReturn);
}

export function useRegisterCasheaDeposit(targetBusinessId?: string) {
  return useCasheaMutation(casheaService.registerDeposit, invalidateCasheaBusiness, targetBusinessId);
}

export function useRegisterCasheaDepositsAcrossBusinesses() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CasheaDepositsAcrossBusinessesInput) =>
      casheaService.registerDepositsAcrossBusinesses(payload),
    onSuccess: (_, variables) => {
      for (const entry of variables.entries) {
        invalidateCasheaBusiness(queryClient, entry.businessId);
      }
    },
  });
}

export function useRevertCasheaDeposit() {
  return useCasheaMutation(casheaService.revertDeposit, invalidateCasheaBusiness);
}

export function useUpdateCasheaSettings() {
  return useCasheaMutation(casheaService.updateSettings, invalidateCasheaSettings);
}
