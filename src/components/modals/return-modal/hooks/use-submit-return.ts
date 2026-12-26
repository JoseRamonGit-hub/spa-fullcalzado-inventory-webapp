import { useRef } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { useConfirmExchange, useConfirmStandaloneRefund } from "@/features/returns";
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

function buildReturnRequestSignature(
  businessId: string | null,
  returnType: "exchange" | "refund",
  returnItems: readonly PendingReturnItem[],
  exchangeItems: readonly PendingExchangeItem[],
  exchangeRate: number,
  notes: string,
) {
  return JSON.stringify({
    businessId,
    returnType,
    exchangeRate,
    notes: notes.trim(),
    returnedItems: returnItems.map((item) => [
      item.productId,
      item.quantity,
      item.priceUsd,
      item.originTransactionId ?? null,
    ]),
    exchangeItems: exchangeItems.map((item) => [item.productId, item.quantity, item.priceUsd]),
  });
}

function toReturnedLineInputs(items: readonly PendingReturnItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    quantity: item.quantity,
    price_usd: item.priceUsd,
    ...(item.originTransactionId ? { origin_transaction_id: item.originTransactionId } : {}),
  }));
}

function toExchangeLineInputs(items: readonly PendingExchangeItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    quantity: item.quantity,
    price_usd: item.priceUsd,
  }));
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
  const confirmExchangeMutation = useConfirmExchange();
  const pendingRequest = useRef<{ signature: string; requestId: string } | null>(null);

  const isSubmissionPending = confirmStandaloneRefundMutation.isPending || confirmExchangeMutation.isPending;

  const resetPendingRequest = () => {
    pendingRequest.current = null;
  };

  const getOrCreateRequestId = (trimmedNotes: string) => {
    const signature = buildReturnRequestSignature(
      businessId,
      returnType,
      returnItems,
      exchangeItems,
      currentExchangeRate,
      trimmedNotes,
    );
    if (pendingRequest.current?.signature !== signature) {
      pendingRequest.current = { signature, requestId: crypto.randomUUID() };
    }
    return pendingRequest.current.requestId;
  };

  const submitReturn = async () => {
    if (!useAuthStore.getState().user || returnItems.length === 0) return;

    const trimmedNotes = notes.trim();
    const requestId = getOrCreateRequestId(trimmedNotes);
    const handleSuccess = () => {
      pendingRequest.current = null;
      clearAll();
      onSuccess();
    };

    if (returnType === "refund") {
      const refundPromise = confirmStandaloneRefundMutation.mutateAsync(
        {
          requestId,
          returnedItems: toReturnedLineInputs(returnItems),
          exchangeRate: currentExchangeRate,
          notes: trimmedNotes || undefined,
        },
        { onSuccess: handleSuccess },
      );

      toast.promise(refundPromise, {
        loading: "Registrando devolución...",
        success: "Devolución registrada correctamente",
        error: (error) => getReturnSubmissionErrorMessage(error, "refund"),
      });

      await refundPromise;
      return;
    }

    const exchangePromise = confirmExchangeMutation.mutateAsync(
      {
        requestId,
        returnedItems: toReturnedLineInputs(returnItems),
        exchangeItems: toExchangeLineInputs(exchangeItems),
        exchangeRate: currentExchangeRate,
        notes: trimmedNotes || undefined,
      },
      { onSuccess: handleSuccess },
    );

    toast.promise(exchangePromise, {
      loading: "Registrando cambio...",
      success: "Cambio registrado correctamente",
      error: (error) => getReturnSubmissionErrorMessage(error, "exchange"),
    });

    await exchangePromise;
  };

  return { submitReturn, isSubmissionPending, resetPendingRequest };
}
