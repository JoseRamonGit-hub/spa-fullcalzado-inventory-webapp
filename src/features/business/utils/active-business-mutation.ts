import { requireActiveBusinessId } from "@/features/business/store/use-business-store";

export function activeBusinessMutationOptions<TVariables, TData>(
  mutationFn: (businessId: string, variables: TVariables) => Promise<TData>,
) {
  return {
    onMutate: () => ({ businessId: requireActiveBusinessId() }),
    mutationFn: (variables: TVariables) => mutationFn(requireActiveBusinessId(), variables),
  };
}
