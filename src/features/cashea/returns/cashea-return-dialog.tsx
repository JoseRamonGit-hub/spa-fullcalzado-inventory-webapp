import { useState } from "react";
import { ArrowLeft, IterationCcw } from "lucide-react";
import { toast } from "sonner";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { Button } from "@/components/ui/button";
import { RadioCardGroup, type RadioCardOption } from "@/components/ui/radio-card-group";
import { useCashCloses } from "@/features/cash-closes";
import { useSaleLines } from "@/features/transactions";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { CasheaReturnMode } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatDateForBackend, formatInteger } from "@/utils/formatters";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { useProcessCasheaReturn, useProcessLiveCasheaReturn } from "../data/use-cashea-mutations";
import { useCasheaSaleReturns } from "../data/use-cashea-queries";
import { useConfirmableCasheaOrderForm } from "../order-form/use-cashea-order-form";
import { CasheaDialogWarning, CasheaOrderInvoice, CasheaOrderSummary } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import type { PendingIndividualOrder } from "../shared/cashea-order-actions";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import { CasheaStepProgress } from "../shared/cashea-step-progress";
import { CasheaReturnConfirmationStep } from "./cashea-return-confirmation-step";
import {
  addProductToCasheaReturnItems,
  buildInitialCasheaReturnItems,
  evaluateCasheaReturnDraft,
  getCasheaReplacementMode,
  getCasheaReturnItemsTotalUsd,
  priceCasheaReturnItem,
  type CasheaReturnCashDirection,
  type CasheaReturnDraftItem,
  type CasheaReturnOrderStatus,
  type CasheaReturnOriginalLine,
} from "./cashea-return-draft";
import { CasheaReturnEditStep, CasheaReturnOrderContextStrip } from "./cashea-return-edit-step";

const SUBMIT_ERROR_MESSAGE = "No se pudo registrar la operación. Revisa la conexión e intenta de nuevo.";

const ORDER_STATUS_OPTIONS: readonly (RadioCardOption & { value: CasheaReturnOrderStatus })[] = [
  {
    value: "live",
    label: "La orden sigue vigente en Cashea",
    description: "Mantiene el monto financiado; cambio o devolución parcial.",
  },
  {
    value: "canceled",
    label: "La orden se canceló en Cashea",
    description: "Anula el monto financiado; devolución total o reemplazo.",
  },
];

const CASH_DIRECTION_STYLES: Record<CasheaReturnCashDirection, { text: string; row: string }> = {
  refund_to_customer: {
    text: "text-destructive",
    row: "bg-destructive/[0.06] text-destructive",
  },
  collect_from_customer: {
    text: "text-success",
    row: "bg-success/[0.06] text-success",
  },
  even: {
    text: "text-foreground",
    row: "bg-muted/35 text-foreground",
  },
};

type CasheaReturnStep = "status" | "edit" | "confirm";

const STEP_DIALOG_WIDTH: Record<CasheaReturnStep, string> = {
  status: "sm:max-w-lg",
  edit: "sm:max-w-[40rem]",
  confirm: "sm:max-w-xl",
};

const WIZARD_STEPS: readonly { id: CasheaReturnStep; label: string }[] = [
  { id: "status", label: "Estado en Cashea" },
  { id: "edit", label: "Productos" },
  { id: "confirm", label: "Confirmación" },
];

export type CasheaReturnCompletedInfo = {
  orderId: string;
  hasTodayCashClose: boolean;
};

type CasheaReturnDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: PendingIndividualOrder;
  initialOrderStatus?: CasheaReturnOrderStatus;
  onCompleted?: (info: CasheaReturnCompletedInfo) => void;
};

export function CasheaReturnDialog({
  isOpen,
  onOpenChange,
  order,
  initialOrderStatus,
  onCompleted,
}: CasheaReturnDialogProps) {
  const today = formatDateForBackend(new Date());

  const exchangeRate = useModalExchangeRate();
  const saleLinesQuery = useSaleLines(order.sale_id, { enabled: isOpen });
  const priorReturnsQuery = useCasheaSaleReturns(order.sale_id, isOpen);
  const todayCashClosesQuery = useCashCloses({ from: today, to: today }, { enabled: isOpen });
  const processMutation = useProcessCasheaReturn();
  const processLiveMutation = useProcessLiveCasheaReturn();
  const isSubmitting = processMutation.isPending || processLiveMutation.isPending;

  const originalLines: CasheaReturnOriginalLine[] = (saleLinesQuery.data ?? []).map((line) => ({
    productId: line.product_id,
    code: line.products?.code ?? "",
    description: formatDocumentProductDescription(line.products),
    quantity: line.quantity,
    priceUsd: line.price_usd,
  }));
  const [step, setStep] = useState<CasheaReturnStep>("status");
  const [orderStatus, setOrderStatus] = useState(initialOrderStatus);
  const [mode, setMode] = useState<CasheaReturnMode>("full_refund");
  const [editedItems, setEditedItems] = useState<CasheaReturnDraftItem[] | null>(null);
  const [isEditingReturnedItems, setIsEditingReturnedItems] = useState(false);
  const [exchangeItems, setExchangeItems] = useState<CasheaReturnDraftItem[]>([]);
  const [note, setNote] = useState("");
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const isLiveOrder = orderStatus === "live";
  const replacementMode = getCasheaReplacementMode(mode, orderStatus);
  const isReplacement = replacementMode !== null;
  const isCasheaReplacement = replacementMode === "replace_cashea";
  const returnedItems = editedItems ?? buildInitialCasheaReturnItems(originalLines, isLiveOrder);
  const totalOriginalUnits = originalLines.reduce((sum, line) => sum + line.quantity, 0);
  const totalReturnedUnits = returnedItems.reduce((sum, item) => sum + item.quantity, 0);
  const isExchange = (isLiveOrder || isReplacement) && exchangeItems.length > 0;
  const replacementOrderForm = useConfirmableCasheaOrderForm(
    isCasheaReplacement && isExchange ? getCasheaReturnItemsTotalUsd(exchangeItems) : null,
  );
  const newCashea = isCasheaReplacement ? replacementOrderForm.confirmedOrder : null;
  const priorReturns = priorReturnsQuery.data ?? [];
  const hasTodayCashClose = (todayCashClosesQuery.data?.length ?? 0) > 0;

  const evaluation = evaluateCasheaReturnDraft({
    order,
    originalLines,
    returnedItems,
    exchangeItems,
    orderStatus,
    mode,
    newPaidTodayUsd: newCashea?.paid_today_usd,
    exchangeRate: exchangeRate.isReady ? exchangeRate.value : null,
    note,
    priorReturnsCount: priorReturns.length,
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && isSubmitting) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = async () => {
    if (!orderStatus || !evaluation.canSubmit || isSubmitting) return;
    setSubmissionError(null);

    const priceItem = (item: CasheaReturnDraftItem) => priceCasheaReturnItem(item, exchangeRate.value);
    try {
      if (isLiveOrder) {
        await processLiveMutation.mutateAsync({
          p_type: isExchange ? "exchange" : "refund",
          p_returned_items: returnedItems.map(priceItem),
          p_new_items: isExchange ? exchangeItems.map(priceItem) : null,
          p_exchange_rate: exchangeRate.value,
          p_origin_sale_id: order.sale_id,
          p_pending_cashea_order_id: order.id,
          p_notes: note.trim() || undefined,
        });
      } else {
        await processMutation.mutateAsync({
          orderId: order.id,
          mode,
          returnedItems: returnedItems.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
          })),
          exchangeRate: exchangeRate.value,
          note: note.trim(),
          useOrderTotalCredit: evaluation.useOrderTotalCredit,
          ...(isReplacement ? { newItems: exchangeItems.map(priceItem) } : {}),
          ...(newCashea ? { newCashea } : {}),
        });
      }

      toast.success(isExchange ? "Cambio Cashea registrado" : "Devolución Cashea registrada");
      onCompleted?.({ orderId: order.id, hasTodayCashClose });
      onOpenChange(false);
    } catch (error) {
      setSubmissionError(getBusinessRuleErrorMessage(error, SUBMIT_ERROR_MESSAGE));
    }
  };

  function keepItem(item: CasheaReturnDraftItem) {
    setExchangeItems((items) =>
      addProductToCasheaReturnItems(
        items,
        {
          id: item.productId,
          code: item.code,
          description: item.description,
          priceUsd: item.unitPriceUsd,
        },
        1,
        originalLines,
      ),
    );
  }

  const requiresDirectReturnEditing =
    evaluation.hasPriorReturns || originalLines.length === 0 || (isLiveOrder && totalOriginalUnits > 1);
  const isReturnEditorOpen = requiresDirectReturnEditing || isEditingReturnedItems;
  const showKeepAction = isReplacement && totalReturnedUnits > 1;

  const { cashActionLabelVes } = evaluation;
  const cashDirectionStyle = CASH_DIRECTION_STYLES[cashActionLabelVes ? "even" : evaluation.cashDirection];
  const showLiveCashPreview =
    step === "edit" && (!isReplacement || (isExchange && (!isCasheaReplacement || newCashea)));

  const footer =
    step === "status" ? (
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
          Cancelar
        </Button>
        <Button type="button" disabled={!orderStatus} onClick={() => setStep("edit")}>
          Continuar
        </Button>
      </div>
    ) : step === "edit" ? (
      <div className="flex w-full flex-col gap-2.5">
        {showLiveCashPreview && (
          <div className="flex flex-col gap-1 border-b pb-2.5 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <span className={cn("font-medium", cashDirectionStyle.text)}>{evaluation.cashActionLabel}</span>
              <span className="flex items-baseline gap-1.5">
                <span className={cn("data-value text-sm font-semibold", cashDirectionStyle.text)}>
                  {formatCurrencyUSD(evaluation.cashAmountUsd)}
                </span>
                {evaluation.cashAmountVes !== null && !cashActionLabelVes && (
                  <span className="data-value text-muted-foreground font-normal">
                    ({formatCurrencyVES(evaluation.cashAmountVes)})
                  </span>
                )}
              </span>
            </div>
            {cashActionLabelVes && evaluation.cashAmountVes !== null && (
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground font-medium">{cashActionLabelVes}</span>
                <span className="data-value text-foreground font-semibold">
                  {formatCurrencyVES(evaluation.cashAmountVes)}
                </span>
              </div>
            )}
          </div>
        )}
        {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setStep("status")}>
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Volver
          </Button>
          <Button
            type="button"
            disabled={
              !evaluation.canProceedToConfirm ||
              saleLinesQuery.isPending ||
              saleLinesQuery.isError ||
              priorReturnsQuery.isPending
            }
            onClick={() => {
              setSubmissionError(null);
              setStep("confirm");
            }}
          >
            Revisar confirmación
          </Button>
        </div>
      </div>
    ) : (
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={() => {
            setSubmissionError(null);
            setStep("edit");
          }}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Volver
        </Button>
        <Button
          type="button"
          disabled={!evaluation.canSubmit || isSubmitting || todayCashClosesQuery.isPending}
          onClick={() => void handleSubmit()}
        >
          {isSubmitting ? "Registrando operación…" : isExchange ? "Confirmar cambio" : "Confirmar devolución"}
        </Button>
      </div>
    );

  return (
    <ResponsiveModal
      open={isOpen}
      onOpenChange={handleOpenChange}
      title={
        <>
          Devolución / Cambio · Orden <CasheaOrderNumber value={order.order_number} />
        </>
      }
      titleClassName="font-heading text-base leading-tight font-bold tracking-tight normal-case"
      headerMedia={
        <CasheaBadgedLogo
          badgeIcon={<IterationCcw strokeWidth={2.5} aria-hidden="true" />}
          badgeClassName={isExchange ? "bg-exchange text-exchange-foreground" : "bg-refund text-refund-foreground"}
        />
      }
      headerSubtitle={
        <>
          <span aria-hidden="true" className="hidden sm:inline">
            ·{" "}
          </span>
          <CasheaOrderInvoice order={order} withLabel />
        </>
      }
      headerExtra={<CasheaStepProgress compact steps={WIZARD_STEPS} current={step} />}
      description="Verifica el estado de la orden en Cashea antes de registrar la devolución o el cambio."
      dialogClassName={STEP_DIALOG_WIDTH[step]}
      avoidCloseFromOutsideClick={isSubmitting}
      avoidCloseFromEsc={isSubmitting}
      bodyClassName="custom-scrollbar flex flex-col gap-3.5 px-4 py-3.5 sm:px-5 [&>*]:shrink-0"
      footerClassName="px-4 py-3 sm:px-5"
      footer={footer}
    >
      {step === "edit" && <CasheaReturnOrderContextStrip order={order} isLiveOrder={isLiveOrder} />}

      {priorReturnsQuery.isError && (
        <CasheaDialogWarning
          role="status"
          action={
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={priorReturnsQuery.isFetching}
              onClick={() => void priorReturnsQuery.refetch()}
            >
              Reintentar
            </Button>
          }
        >
          <p>No pudimos verificar si existen devoluciones previas vinculadas a esta Venta.</p>
        </CasheaDialogWarning>
      )}

      {evaluation.hasPriorReturns && (
        <CasheaDialogWarning role="status">
          <p>
            Esta Venta ya tiene{" "}
            <strong>
              {priorReturns.length === 1
                ? "1 devolución o cambio previo"
                : `${formatInteger(priorReturns.length)} devoluciones o cambios previos`}
            </strong>{" "}
            vinculados. Verifica los Productos antes de confirmar.
          </p>
        </CasheaDialogWarning>
      )}

      {step === "status" ? (
        <>
          <CasheaOrderSummary order={order} label="Datos de la Orden Cashea" showInvoice={false} />
          <RadioCardGroup
            label="Estado en el panel de Cashea"
            options={ORDER_STATUS_OPTIONS}
            value={orderStatus ?? ""}
            onValueChange={(value) => {
              if ((value === "live" || value === "canceled") && value !== orderStatus) {
                setOrderStatus(value);
                setEditedItems(null);
                setIsEditingReturnedItems(false);
                setExchangeItems([]);
              }
            }}
            layout="stack"
            compact
            required
          />
        </>
      ) : step === "edit" ? (
        <CasheaReturnEditStep
          order={order}
          orderStatus={orderStatus}
          isLiveOrder={isLiveOrder}
          isReplacement={isReplacement}
          isCasheaReplacement={isCasheaReplacement}
          mode={mode}
          onModeChange={setMode}
          evaluation={evaluation}
          totalOriginalUnits={totalOriginalUnits}
          originalLines={originalLines}
          returnedItems={returnedItems}
          editedItems={editedItems}
          onEditedItemsChange={setEditedItems}
          isReturnEditorOpen={isReturnEditorOpen}
          requiresDirectReturnEditing={requiresDirectReturnEditing}
          onEditingReturnedItemsChange={setIsEditingReturnedItems}
          showKeepAction={showKeepAction}
          onKeepItem={keepItem}
          exchangeItems={exchangeItems}
          onExchangeItemsChange={setExchangeItems}
          replacementOrderForm={replacementOrderForm}
          note={note}
          onNoteChange={setNote}
          isSubmitting={isSubmitting}
          saleLinesPending={saleLinesQuery.isPending}
          saleLinesError={saleLinesQuery.isError}
          saleLinesFetching={saleLinesQuery.isFetching}
          onRetrySaleLines={() => void saleLinesQuery.refetch()}
        />
      ) : (
        <CasheaReturnConfirmationStep
          order={order}
          evaluation={evaluation}
          isLiveOrder={isLiveOrder}
          isReplacement={isReplacement}
          isExchange={isExchange}
          returnedItems={returnedItems}
          exchangeItems={exchangeItems}
          newCashea={newCashea}
          note={note}
          hasTodayCashClose={hasTodayCashClose}
          submissionError={submissionError}
          cashDirectionRowClassName={cashDirectionStyle.row}
          exchangeRate={exchangeRate}
        />
      )}
    </ResponsiveModal>
  );
}
