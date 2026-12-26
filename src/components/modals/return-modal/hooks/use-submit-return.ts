import { useRef } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { useConfirmStandaloneRefund, useCreateReturn } from "@/features/returns";
import type { PendingReturnItem, PendingExchangeItem } from "../types";
import { getReturnSubmissionErrorMessage } from "@/components/modals/shared/submission-messages";

type UseSubmitReturnProps = {
  returnItems: readonly PendingReturnItem[];
  exchangeItems: readonly PendingExchangeItem[];
  returnType: "exchange" | "refund";
  currentExchangeRate: number;
  notes: string;
  clearAll: () => void;
  onSuccess: () => void;
};

function buildRefundRequestSignature(
  businessId: string | null,
  returnItems: readonly PendingReturnItem[],
  exchangeRate: number,
  notes: string,
) {
  return JSON.stringify({
    businessId,
    exchangeRate,
    notes: notes.trim(),
    items: returnItems.map((item) => [item.productId, item.quantity, item.priceUsd]),
  });
}

export function useSubmitReturn({
  returnItems,
  exchangeItems,
  returnType,
  currentExchangeRate,
  notes,
  clearAll,
  onSuccess,
}: UseSubmitReturnProps) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const confirmStandaloneRefundMutation = useConfirmStandaloneRefund();
  const createReturnMutation = useCreateReturn();
  const pendingRefundRequest = useRef<{ signature: string; requestId: string } | null>(null);

  const isSubmissionPending = confirmStandaloneRefundMutation.isPending || createReturnMutation.isPending;

  const resetPendingRequest = () => {
    pendingRefundRequest.current = null;
  };

  const submitReturn = async () => {
    if (!useAuthStore.getState().user || returnItems.length === 0) return;

    const trimmedNotes = notes.trim();

    if (returnType === "refund") {
      const signature = buildRefundRequestSignature(businessId, returnItems, currentExchangeRate, trimmedNotes);
      if (pendingRefundRequest.current?.signature !== signature) {
        pendingRefundRequest.current = { signature, requestId: crypto.randomUUID() };
      }

      const refundPromise = confirmStandaloneRefundMutation.mutateAsync(
        {
          requestId: pendingRefundRequest.current.requestId,
          returnedItems: returnItems.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
            price_usd: item.priceUsd,
          })),
          exchangeRate: currentExchangeRate,
          notes: trimmedNotes || undefined,
        },
        {
          onSuccess: () => {
            pendingRefundRequest.current = null;
            clearAll();
            onSuccess();
          },
        },
      );

      toast.promise(refundPromise, {
        loading: "Registrando devolución...",
        success: "Devolución registrada correctamente",
        error: (error) => getReturnSubmissionErrorMessage(error, "refund"),
      });

      await refundPromise;
      return;
    }

    const payload = {
      p_type: "exchange" as const,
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
      p_notes: trimmedNotes || undefined,
    };

    const returnPromise = createReturnMutation.mutateAsync(payload, {
      onSuccess: () => {
        clearAll();
        onSuccess();
      },
    });

    toast.promise(returnPromise, {
      loading: "Registrando cambio...",
      success: "Cambio registrado correctamente",
      error: (error) => getReturnSubmissionErrorMessage(error, "exchange"),
    });

    await returnPromise;
  };

  return { submitReturn, isSubmissionPending, resetPendingRequest };
}
