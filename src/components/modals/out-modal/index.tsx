import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";

import { usePendingSaleLines } from "./hooks/use-pending-sale-lines";
import { useSubmitSale } from "./hooks/use-submit-sale";
import { ProductSaleForm } from "./components/product-sale-form";
import { SalesSummaryFooter } from "./components/sales-summary-footer";
import { ConfirmSaleDialog } from "./components/confirm-sale-dialog";
import { useModalKeyboardShortcuts } from "@/components/modals/shared/use-modal-keyboard-shortcuts";
import { PendingSaleLinesPanel } from "./components/pending-sale-lines-panel";
import { SalesSummaryBlock } from "./components/sales-summary-block";
import { useCasheaOrderForm } from "@/features/cashea";
import { CasheaPaymentSection } from "./components/cashea-payment-section";

type OutModalProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
};

export function OutModal({ isOpen, onOpenChange }: OutModalProps) {
  const navigate = useNavigate();
  const exchangeRate = useModalExchangeRate();

  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [isCasheaPayment, setIsCasheaPayment] = useState(false);
  const [rawSurchargeUsd, setRawSurchargeUsd] = useState<number | null>(null);

  const effectiveSurchargeInput = isCasheaPayment ? 0 : rawSurchargeUsd;
  const {
    pendingSaleLines,
    addPendingSaleLine,
    removePendingSaleLine,
    clearPendingSaleLines,
    productsTotalUsd,
    productsTotalVes,
    surchargeUsd,
    surchargeVes,
    totalAmountUsd,
    totalAmountVes,
  } = usePendingSaleLines(exchangeRate.isReady ? exchangeRate.value : undefined, effectiveSurchargeInput);

  const casheaOrderForm = useCasheaOrderForm(pendingSaleLines.length ? totalAmountUsd : null);
  const casheaOrder = isCasheaPayment ? casheaOrderForm.evaluation.order : null;
  const isCasheaIncomplete = isCasheaPayment && casheaOrder === null;
  const canOpenConfirmDialog = pendingSaleLines.length > 0 && exchangeRate.isReady && !isCasheaIncomplete;

  const clearSale = () => {
    clearPendingSaleLines();
    setRawSurchargeUsd(null);
    setIsCasheaPayment(false);
    casheaOrderForm.form.reset();
  };

  const handleSubmissionSuccess = () => {
    setIsConfirmDialogOpen(false);
    onOpenChange(false);
    navigate({ to: "/transactions" });
  };

  const { submitSale, isSubmissionPending, resetPendingSaleRequest } = useSubmitSale({
    pendingSaleLines,
    currentExchangeRate: exchangeRate.value,
    surchargeUsd,
    casheaOrder,
    clearPendingSaleLines: clearSale,
    onSuccess: handleSubmissionSuccess,
  });

  const openConfirmDialog = () => {
    if (canOpenConfirmDialog) setIsConfirmDialogOpen(true);
  };

  const handleModalOpenChange = (isCurrentlyOpen: boolean) => {
    if (!isCurrentlyOpen) {
      resetPendingSaleRequest();
      clearSale();
    }
    onOpenChange(isCurrentlyOpen);
  };

  const keyboardShortcuts = [
    {
      key: "enter",
      shiftKey: true,
      when: canOpenConfirmDialog && !isConfirmDialogOpen,
      stopPropagation: true,
      onTrigger: openConfirmDialog,
    },
  ];

  useModalKeyboardShortcuts({ enabled: isOpen, shortcuts: keyboardShortcuts });

  return (
    <>
      <ResponsiveModal
        open={isOpen}
        onOpenChange={handleModalOpenChange}
        title="Registrar Venta"
        description="Agrega productos a la Venta y confirma con Shift + Enter."
        dialogClassName="sm:max-w-5xl"
        avoidCloseFromOutsideClick
        avoidCloseFromEsc
        footer={
          <SalesSummaryFooter
            pendingSaleLines={pendingSaleLines}
            exchangeRate={exchangeRate}
            isSubmissionPending={isSubmissionPending}
            isCasheaIncomplete={isCasheaIncomplete}
            onOpenConfirmDialog={openConfirmDialog}
          />
        }
      >
        <section className="flex flex-col gap-3 md:gap-4">
          <ProductSaleForm exchangeRate={exchangeRate} onAddPendingSaleLine={addPendingSaleLine} />

          <div className="grid min-h-0 gap-3 md:grid-cols-[minmax(0,1fr)_17rem]">
            <PendingSaleLinesPanel
              pendingSaleLines={pendingSaleLines}
              onRemovePendingSaleLine={removePendingSaleLine}
            />
            <SalesSummaryBlock
              exchangeRate={exchangeRate}
              productsTotalUsd={productsTotalUsd}
              surchargeUsd={isCasheaPayment ? null : rawSurchargeUsd}
              onSurchargeUsdChange={setRawSurchargeUsd}
              totalAmountUsd={totalAmountUsd}
              totalAmountVes={totalAmountVes}
              surchargeDisabled={isSubmissionPending || isCasheaPayment}
            />
          </div>

          <CasheaPaymentSection
            isCasheaPayment={isCasheaPayment}
            onCasheaPaymentChange={setIsCasheaPayment}
            orderForm={casheaOrderForm}
            disabled={isSubmissionPending}
          />
        </section>
      </ResponsiveModal>

      <ConfirmSaleDialog
        isOpen={isConfirmDialogOpen}
        onOpenChange={setIsConfirmDialogOpen}
        pendingSaleLines={pendingSaleLines}
        exchangeRate={exchangeRate}
        productsTotalUsd={productsTotalUsd}
        productsTotalVes={productsTotalVes}
        surchargeUsd={surchargeUsd}
        surchargeVes={surchargeVes}
        totalAmountUsd={totalAmountUsd}
        totalAmountVes={totalAmountVes}
        casheaOrder={casheaOrder}
        casheaSaleTotalMismatch={casheaOrderForm.evaluation.saleTotalMismatch}
        isSubmissionPending={isSubmissionPending}
        onConfirmSubmit={submitSale}
      />
    </>
  );
}
