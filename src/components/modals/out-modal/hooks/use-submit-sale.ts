import { useRef } from "react";
import { toast } from "sonner";
import { useAuthStore, useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { useConfirmSale, useCreateSale } from "@/features/transactions";
import type { PendingSaleLine } from "../types";
import type { CasheaOrderInput } from "@/types";
import { getSaleSubmissionErrorMessage } from "@/components/modals/shared/submission-messages";

type SubmitSaleOptions = {
  pendingSaleLines: PendingSaleLine[];
  currentExchangeRate: number;
  surchargeUsd?: number;
  casheaOrder: CasheaOrderInput | null;
  clearPendingSaleLines: () => void;
  onSuccess: () => void;
};

type PendingSaleRequest = {
  businessId: string;
  draftLinesKey: string;
  exchangeRate: number;
  surchargeUsd: number;
  requestId: string;
};

function buildSaleDraftLinesKey(pendingSaleLines: readonly PendingSaleLine[]): string {
  return JSON.stringify(pendingSaleLines.map((line) => [line.tempId, line.productId, line.quantity, line.priceUsd]));
}

export function useSubmitSale({
  pendingSaleLines,
  currentExchangeRate,
  surchargeUsd = 0,
  casheaOrder,
  clearPendingSaleLines,
  onSuccess,
}: SubmitSaleOptions) {
  const currentUser = useAuthStore((state) => state.user);
  const canConfirm = useCan("operations.use");
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const confirmSaleMutation = useConfirmSale();
  const createSaleMutation = useCreateSale();
  const pendingSaleRequest = useRef<PendingSaleRequest | null>(null);

  const isSubmissionPending = confirmSaleMutation.isPending || createSaleMutation.isPending;

  const resetPendingSaleRequest = () => {
    pendingSaleRequest.current = null;
  };

  const handleSubmissionSuccess = () => {
    resetPendingSaleRequest();
    clearPendingSaleLines();
    onSuccess();
  };

  const submitSale = async () => {
    const hasNoLines = pendingSaleLines.length === 0;
    if (!currentUser || !canConfirm || !businessId || hasNoLines) return;

    const lineCount = pendingSaleLines.length;
    const lineLabel = lineCount === 1 ? "1 producto" : `${lineCount} productos`;
    const saleLabel = casheaOrder ? "Venta Cashea" : "venta";

    let salePromise: Promise<unknown>;

    if (casheaOrder) {
      salePromise = createSaleMutation.mutateAsync(
        {
          p_items: pendingSaleLines.map((saleLine) => ({
            product_id: saleLine.productId,
            quantity: saleLine.quantity,
            price_usd: saleLine.priceUsd,
            price_ves: saleLine.priceVes,
          })),
          p_exchange_rate: currentExchangeRate,
          p_cashea: casheaOrder,
        },
        { onSuccess: handleSubmissionSuccess },
      );
    } else {
      const draftLinesKey = buildSaleDraftLinesKey(pendingSaleLines);
      let activeRequest = pendingSaleRequest.current;
      if (
        !activeRequest ||
        activeRequest.businessId !== businessId ||
        activeRequest.draftLinesKey !== draftLinesKey ||
        activeRequest.exchangeRate !== currentExchangeRate ||
        activeRequest.surchargeUsd !== surchargeUsd
      ) {
        activeRequest = {
          businessId,
          draftLinesKey,
          exchangeRate: currentExchangeRate,
          surchargeUsd,
          requestId: crypto.randomUUID(),
        };
        pendingSaleRequest.current = activeRequest;
      }

      salePromise = confirmSaleMutation.mutateAsync(
        {
          requestId: activeRequest.requestId,
          lines: pendingSaleLines.map((saleLine) => ({
            product_id: saleLine.productId,
            quantity: saleLine.quantity,
            price_usd: saleLine.priceUsd,
          })),
          exchangeRate: currentExchangeRate,
          surchargeUsd,
        },
        { onSuccess: handleSubmissionSuccess },
      );
    }

    toast.promise(salePromise, {
      loading: `Registrando ${saleLabel} con ${lineLabel}...`,
      success: casheaOrder ? "Venta Cashea registrada correctamente" : "Venta registrada correctamente",
      error: getSaleSubmissionErrorMessage,
    });

    await salePromise;
  };

  return { submitSale, isSubmissionPending, resetPendingSaleRequest };
}
