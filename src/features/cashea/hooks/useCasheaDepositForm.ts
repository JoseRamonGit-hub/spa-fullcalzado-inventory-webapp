import { useStore } from "@tanstack/react-form";
import { useAppForm } from "@/hooks/form";
import type { CasheaDepositInput, CasheaOrder } from "@/types";
import { formatDateForBackend } from "@/utils/formatters";
import { draftFieldOptions } from "@/utils/form-validators";
import { createCasheaDepositDraft, evaluateCasheaDepositDraft, type CasheaDepositDraft } from "../cashea-deposit-draft";

type UseCasheaDepositFormOptions = {
  orders: readonly CasheaOrder[];
  initialDraft?: CasheaDepositDraft;
  expectedNetUsdOverride?: number;
  onSubmit: (deposit: CasheaDepositInput) => Promise<void> | void;
};

export function useCasheaDepositForm({
  orders,
  initialDraft,
  expectedNetUsdOverride,
  onSubmit,
}: UseCasheaDepositFormOptions) {
  const today = formatDateForBackend(new Date());
  const evaluationOptions = expectedNetUsdOverride !== undefined ? { expectedNetUsdOverride } : undefined;

  const form = useAppForm({
    defaultValues: initialDraft ?? createCasheaDepositDraft(today),
    onSubmit: async () => {
      if (!deposit) return;
      await onSubmit(deposit);
    },
  });

  const draft = useStore(form.store, (state) => state.values);
  const { preview, deposit } = evaluateCasheaDepositDraft(draft, orders, today, evaluationOptions);

  const fieldOptions = <TName extends keyof CasheaDepositDraft>(name: TName) =>
    draftFieldOptions(
      name,
      () => form.state.values,
      (values) => evaluateCasheaDepositDraft(values, orders, today, evaluationOptions).fieldErrors,
    );

  return {
    form,
    today,
    preview,
    deposit,
    fieldOptions,
  };
}

export type CasheaDepositFormController = ReturnType<typeof useCasheaDepositForm>;
