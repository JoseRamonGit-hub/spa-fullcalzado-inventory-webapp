import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "../store/use-business-store";

export function useBusinessMutation<TData, TVariables = void>(
  confirm: (businessId: string, variables: TVariables) => Promise<TData>,
  invalidate: (client: QueryClient, businessId: string, variables: TVariables) => void,
  targetBusinessId?: string,
) {
  const client = useQueryClient();
  const sessionEpoch = useAuthStore((state) => state.sessionEpoch);
  const businessId = useBusinessStore((state) => targetBusinessId ?? state.activeBusinessId);
  return useMutation({
    mutationKey: ["business", businessId, sessionEpoch],
    mutationFn: (variables: TVariables) => {
      if (!businessId || sessionEpoch !== useAuthStore.getState().sessionEpoch) {
        throw new Error("El acceso al negocio cambió. Vuelve a confirmar la operación.");
      }
      return confirm(businessId, variables);
    },
    onSuccess: (_, variables) => {
      if (businessId && sessionEpoch === useAuthStore.getState().sessionEpoch) {
        invalidate(client, businessId, variables);
      }
    },
  });
}
