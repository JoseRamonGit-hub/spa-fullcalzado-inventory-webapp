import { useMutation, useQueryClient } from "@tanstack/react-query";
import { casheaService } from "@/services/casheaService";
import { activeBusinessMutationOptions } from "@/features/business/utils/active-business-mutation";
import { transactionKeys } from "@/features/transactions/hooks/useTransactionQueries";
import { cashCloseKeys } from "@/features/cash-closes/hooks/useCashCloseQueries";
import { dashboardKeys } from "@/features/dashboard/hooks/useDashboardMetrics";
import type { CasheaOrderInput, CasheaSettingsUpdate } from "@/types";
import { casheaKeys } from "./useCasheaQueries";

type AttachCasheaOrderVariables = {
  saleId: string;
  order: CasheaOrderInput;
};

type InvalidationScope = "order-lifecycle" | "deposit" | "settings";

function useCasheaMutation<TVariables, TData>(
  mutationFn: (businessId: string, variables: TVariables) => Promise<TData>,
  scope: InvalidationScope,
) {
  const queryClient = useQueryClient();

  return useMutation({
    ...activeBusinessMutationOptions(mutationFn),
    onSuccess: (_, variables, { businessId }) => {
      if (scope === "order-lifecycle") {
        // Asociar, ajustar o anular una orden impacta ventas, cierres/días sin cerrar y métricas diarias.
        queryClient.invalidateQueries({ queryKey: transactionKeys.business(businessId) });
        queryClient.invalidateQueries({ queryKey: cashCloseKeys.summaries(businessId) });
        queryClient.invalidateQueries({ queryKey: cashCloseKeys.unclosed(businessId) });
        queryClient.invalidateQueries({ queryKey: dashboardKeys.business(businessId) });
        queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
        return;
      }

      if (scope === "deposit") {
        // Cobrar o revertir un depósito no altera ventas ni cierres; solo cuentas por cobrar (incluyendo tarjeta del dashboard).
        queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
        return;
      }

      // Actualizar tasas solo afecta settings y, si se reaplica a pendientes, órdenes y resumen por cobrar.
      const settingsUpdate = variables as unknown as CasheaSettingsUpdate;
      if (settingsUpdate.applyToPending) {
        queryClient.invalidateQueries({ queryKey: casheaKeys.business(businessId) });
      } else {
        queryClient.invalidateQueries({ queryKey: casheaKeys.settings(businessId) });
      }
    },
  });
}

export function useAttachCasheaOrder() {
  return useCasheaMutation(
    (businessId, { saleId, order }: AttachCasheaOrderVariables) => casheaService.attachOrder(businessId, saleId, order),
    "order-lifecycle",
  );
}

export function useVoidCasheaOrder() {
  return useCasheaMutation(casheaService.voidOrder, "order-lifecycle");
}

export function useAdjustCasheaOrder() {
  return useCasheaMutation(casheaService.adjustOrder, "order-lifecycle");
}

export function useRegisterCasheaDeposit() {
  return useCasheaMutation(casheaService.registerDeposit, "deposit");
}

export function useRevertCasheaDeposit() {
  return useCasheaMutation(casheaService.revertDeposit, "deposit");
}

export function useUpdateCasheaSettings() {
  return useCasheaMutation(casheaService.updateSettings, "settings");
}
