import { useRef } from "react";
import { toast } from "sonner";
import { useAuthStore, useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { useConfirmCasheaSale, useConfirmSale } from "@/features/transactions";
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
  casheaOrderKey: string | null;
  requestId: string;
};

function buildSaleDraftLinesKey(pendingSaleLines: readonly PendingSaleLine[]): string {
  return JSON.stringify(pendingSaleLines.map((line) => [line.tempId, line.productId, line.quantity, line.priceUsd]));
}

function buildCasheaOrderKey(casheaOrder: CasheaOrderInput | null): string | null {
  if (!casheaOrder) return null;
  return JSON.stringify([
    casheaOrder.order_number,
    casheaOrder.invoice_number,
    casheaOrder.total_usd,
    casheaOrder.paid_today_usd,
    casheaOrder.financed_usd,
    casheaOrder.coupon_usd ?? 0,
    casheaOrder.initial_coupon_usd ?? 0,
  ]);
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
  const confirmCasheaSaleMutation = useConfirmCasheaSale();
  const pendingSaleRequest = useRef<PendingSaleRequest | null>(null);

  const isSubmissionPending = confirmSaleMutation.isPending || confirmCasheaSaleMutation.isPending;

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

    const draftLinesKey = buildSaleDraftLinesKey(pendingSaleLines);
    const casheaOrderKey = buildCasheaOrderKey(casheaOrder);
    let activeRequest = pendingSaleRequest.current;
    if (
      !activeRequest ||
      activeRequest.businessId !== businessId ||
      activeRequest.draftLinesKey !== draftLinesKey ||
      activeRequest.exchangeRate !== currentExchangeRate ||
      activeRequest.surchargeUsd !== surchargeUsd ||
      activeRequest.casheaOrderKey !== casheaOrderKey
    ) {
      activeRequest = {
        businessId,
        draftLinesKey,
        exchangeRate: currentExchangeRate,
        surchargeUsd,
        casheaOrderKey,
        requestId: crypto.randomUUID(),
      };
      pendingSaleRequest.current = activeRequest;
    }

    const saleLines = pendingSaleLines.map((saleLine) => ({
      product_id: saleLine.productId,
      quantity: saleLine.quantity,
      price_usd: saleLine.priceUsd,
    }));

    const salePromise = casheaOrder
      ? confirmCasheaSaleMutation.mutateAsync(
          {
            requestId: activeRequest.requestId,
            lines: saleLines,
            exchangeRate: currentExchangeRate,
            surchargeUsd,
            cashea: casheaOrder,
          },
          { onSuccess: handleSubmissionSuccess },
        )
      : confirmSaleMutation.mutateAsync(
          {
            requestId: activeRequest.requestId,
            lines: saleLines,
            exchangeRate: currentExchangeRate,
            surchargeUsd,
          },
          { onSuccess: handleSubmissionSuccess },
        );

    toast.promise(salePromise, {
      loading: `Registrando ${saleLabel} con ${lineLabel}...`,
      success: casheaOrder ? "Venta Cashea registrada correctamente" : "Venta registrada correctamente",
      error: getSaleSubmissionErrorMessage,
    });

    await salePromise;
  };

  return { submitSale, isSubmissionPending, resetPendingSaleRequest };
}
