import { toast } from "sonner";
import { useAuthStore } from "@/features/auth";
import { useCreateReturn } from "@/features/returns";
import type { PendingReturnItem, PendingExchangeItem } from "../types";
import { MODAL_SUBMISSION_ERROR_MESSAGES } from "@/components/modals/shared/submission-messages";

type UseSubmitReturnProps = {
  returnItems: readonly PendingReturnItem[];
  exchangeItems: readonly PendingExchangeItem[];
  returnType: "exchange" | "refund";
  currentExchangeRate: number;
  notes: string;
  clearAll: () => void;
  onSuccess: () => void;
};

export function useSubmitReturn({
  returnItems,
  exchangeItems,
  returnType,
  currentExchangeRate,
  notes,
  clearAll,
  onSuccess,
}: UseSubmitReturnProps) {
  const createReturnMutation = useCreateReturn();

  const isSubmissionPending = createReturnMutation.isPending;

  const submitReturn = async () => {
    if (!useAuthStore.getState().user || returnItems.length === 0) return;

    const payload = {
      p_type: returnType as "exchange" | "refund",
      p_returned_items: returnItems.map((item) => ({
        product_id: item.productId,
        quantity: item.quantity,
        price_usd: item.priceUsd,
        price_ves: item.priceVes,
      })),
      p_new_items:
        exchangeItems.length > 0
          ? exchangeItems.map((item) => ({
              product_id: item.productId,
              quantity: item.quantity,
              price_usd: item.priceUsd,
              price_ves: item.priceVes,
            }))
          : null,
      p_exchange_rate: currentExchangeRate,
      p_notes: notes || undefined,
    };

    const label = returnType === "exchange" ? "cambio" : "devolución";

    const returnPromise = createReturnMutation.mutateAsync(payload, {
      onSuccess: () => {
        clearAll();
        onSuccess();
      },
    });

    toast.promise(returnPromise, {
      loading: `Registrando ${label}...`,
      success: `${label.charAt(0).toUpperCase() + label.slice(1)} registrado correctamente`,
      error:
        returnType === "exchange" ? MODAL_SUBMISSION_ERROR_MESSAGES.exchange : MODAL_SUBMISSION_ERROR_MESSAGES.refund,
    });

    await returnPromise;
  };

  return { submitReturn, isSubmissionPending };
}
