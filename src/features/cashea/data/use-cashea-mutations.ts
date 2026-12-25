import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { casheaService } from "@/services/cashea-service";
import { returnsService } from "@/services/returns-service";
import { useBusinessMutation } from "@/features/business";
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

export function useAttachCasheaOrder() {
  return useBusinessMutation(
    (businessId, { saleId, order }: AttachCasheaOrderVariables) => casheaService.attachOrder(businessId, saleId, order),
    invalidateOrderLifecycle,
  );
}

export function useVoidCasheaOrder() {
  return useBusinessMutation(casheaService.voidOrder, invalidateOrderLifecycle);
}

export function useAdjustCasheaOrder(targetBusinessId?: string) {
  return useBusinessMutation(casheaService.adjustOrder, invalidateOrderLifecycle, targetBusinessId);
}

export function useProcessCasheaReturn() {
  return useBusinessMutation(casheaService.processReturn, invalidateCasheaReturn);
}

export function useProcessLiveCasheaReturn() {
  return useBusinessMutation(returnsService.processReturn, invalidateCasheaReturn);
}

export function useRegisterCasheaDeposit(targetBusinessId?: string) {
  return useBusinessMutation(casheaService.registerDeposit, invalidateCasheaBusiness, targetBusinessId);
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
  return useBusinessMutation(casheaService.revertDeposit, invalidateCasheaBusiness);
}

export function useUpdateCasheaSettings() {
  return useBusinessMutation(casheaService.updateSettings, invalidateCasheaSettings);
}
