import { useId, useState } from "react";
import { ArrowLeft, Check, IterationCcw } from "lucide-react";
import { toast } from "sonner";
import { COMPACT_FIELD_LABEL_CLASS_NAME } from "@/components/forms/field-wrapper";
import { ReturnMovementBadge } from "@/components/modals/return-modal/components/return-movement-badge";
import { ConfirmationAmounts } from "@/components/modals/shared/confirmation-amounts";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioCardGroup, type RadioCardOption } from "@/components/ui/radio-card-group";
import { Skeleton } from "@/components/ui/skeleton";
import { TableHead } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCashCloses } from "@/features/cash-closes/hooks/useCashCloseQueries";
import { useSaleLines } from "@/features/transactions/hooks/useTransactionQueries";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { CasheaOrder, CasheaReturnMode } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatDateForBackend, formatInteger } from "@/utils/formatters";
import {
  addProductToCasheaReturnItems,
  buildInitialCasheaReturnItems,
  evaluateCasheaReturnDraft,
  getCasheaReplacementMode,
  getCasheaReturnItemsTotalUsd,
  getCasheaReturnLineTotalUsd,
  priceCasheaReturnItem,
  type CasheaReturnCashDirection,
  type CasheaReturnDraftItem,
  type CasheaReturnOrderStatus,
  type CasheaReturnOriginalLine,
} from "../cashea-return-draft";
import { useProcessCasheaReturn, useProcessLiveCasheaReturn } from "../hooks/useCasheaMutations";
import { useConfirmableCasheaOrderForm } from "../hooks/useCasheaOrderForm";
import { useCasheaSaleReturns } from "../hooks/useCasheaQueries";
import {
  CasheaDialogError,
  CasheaDialogSummary,
  CasheaDialogWarning,
  CasheaOrderInvoice,
  CasheaOrderSummary,
} from "./cashea-dialog-summary";
import { CasheaBadgedLogo } from "./cashea-logo-icon";
import { CasheaOrderFormCard } from "./cashea-order-form-card";
import { CasheaOrderNumber } from "./cashea-order-primitives";
import { CasheaReturnItemsEditor } from "./cashea-return-items-editor";

const SUBMIT_ERROR_MESSAGE = "No se pudo registrar la operación. Revisa la conexión e intenta de nuevo.";

const ORDER_STATUS_OPTIONS: readonly (RadioCardOption & { value: CasheaReturnOrderStatus })[] = [
  {
    value: "live",
    label: "La orden sigue vigente en Cashea",
    description: "Conserva la cuenta por cobrar pendiente y registra un cambio o devolución parcial.",
  },
  {
    value: "canceled",
    label: "La orden se canceló en Cashea",
    description: "Anula la cuenta por cobrar y registra la devolución total o el reemplazo en caja.",
  },
];

const RETURN_MODES = [
  {
    value: "full_refund",
    label: "Devolución total",
    description: "Reintegra los productos al inventario y reembolsa la Inicial pagada en tienda.",
  },
  {
    value: "replace_cash",
    label: "Cambio o devolución parcial pagando diferencia de contado",
    description: "Anula la orden anterior y genera una nueva Venta de contado por los productos que se lleva.",
  },
  {
    value: "replace_cashea",
    label: "Cambio o devolución parcial con una nueva Orden Cashea",
    description: "Anula la orden anterior y vincula la nueva Orden Cashea por los productos de reemplazo.",
  },
] as const satisfies readonly (RadioCardOption & { value: CasheaReturnMode })[];

const CASH_DIRECTION_STYLES: Record<CasheaReturnCashDirection, { strip: string; row: string }> = {
  refund_to_customer: {
    strip: "border-destructive/30 bg-destructive/8 text-destructive",
    row: "bg-destructive/8 text-destructive",
  },
  collect_from_customer: {
    strip: "border-success/30 bg-success/8 text-success",
    row: "bg-success/8 text-success",
  },
  even: {
    strip: "border-border bg-muted/40 text-foreground",
    row: "bg-muted/35 text-foreground",
  },
};

type CasheaReturnStep = "status" | "edit" | "confirm";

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
  order: CasheaOrder;
  initialOrderStatus?: CasheaReturnOrderStatus;
  onCompleted?: (info: CasheaReturnCompletedInfo) => void;
};

function formatSignedUsd(amount: number) {
  if (amount > 0) return `+${formatCurrencyUSD(amount)}`;
  if (amount < 0) return `-${formatCurrencyUSD(Math.abs(amount))}`;
  return formatCurrencyUSD(0);
}

function StepProgress({ current }: { current: CasheaReturnStep }) {
  const activeIndex = WIZARD_STEPS.findIndex((item) => item.id === current);

  return (
    <ol
      aria-label="Pasos del asistente"
      className="bg-muted/35 flex items-center gap-2 border-t px-4 py-1.5 text-[11px] sm:px-5"
    >
      {WIZARD_STEPS.map((item, index) => {
        const isCurrent = index === activeIndex;
        const isDone = index < activeIndex;
        return (
          <li
            key={item.id}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "flex min-w-0 items-center gap-1.5",
              isCurrent
                ? "text-primary font-semibold"
                : isDone
                  ? "text-foreground font-medium"
                  : "text-muted-foreground",
            )}
          >
            {index > 0 && (
              <span aria-hidden="true" className="text-border select-none">
                /
              </span>
            )}
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums",
                isCurrent && "bg-primary text-primary-foreground",
                isDone && "bg-primary/15 text-primary",
                !isCurrent && !isDone && "bg-muted text-muted-foreground",
              )}
            >
              {isDone ? <Check className="size-2.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className="truncate">{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function CasheaReturnDialog({
  isOpen,
  onOpenChange,
  order,
  initialOrderStatus,
  onCompleted,
}: CasheaReturnDialogProps) {
  const noteId = useId();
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
    description: line.products?.description ?? "Producto sin descripción",
    quantity: line.quantity,
    priceUsd: line.price_usd,
  }));
  const [step, setStep] = useState<CasheaReturnStep>("status");
  const [orderStatus, setOrderStatus] = useState(initialOrderStatus);
  const [mode, setMode] = useState<CasheaReturnMode>("full_refund");
  const [editedItems, setEditedItems] = useState<CasheaReturnDraftItem[] | null>(null);
  const [exchangeItems, setExchangeItems] = useState<CasheaReturnDraftItem[]>([]);
  const [note, setNote] = useState("");
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const isLiveOrder = orderStatus === "live";
  const replacementMode = getCasheaReplacementMode(mode, orderStatus);
  const isReplacement = replacementMode !== null;
  const isCasheaReplacement = replacementMode === "replace_cashea";
  const returnedItems = editedItems ?? buildInitialCasheaReturnItems(originalLines, isLiveOrder);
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

  const { cashActionLabelVes } = evaluation;
  const cashDirectionStyle = CASH_DIRECTION_STYLES[cashActionLabelVes ? "even" : evaluation.cashDirection];
  const showLiveCashPreview =
    step === "edit" && (!isReplacement || (isExchange && (!isCasheaReplacement || newCashea)));

  const confirmFooterNote = !isReplacement ? (
    <p>
      {isLiveOrder
        ? "La Orden Cashea sigue vigente y Cashea mantiene el saldo por pagar al Negocio."
        : evaluation.matchesOriginalSale
          ? order.initial_coupon_usd > 0
            ? `Corresponde a la Inicial pagada por el cliente (excluye el Monto financiado de ${formatCurrencyUSD(order.financed_usd)} y el Cupón de cuota inicial de ${formatCurrencyUSD(order.initial_coupon_usd)}).`
            : `Corresponde a la Inicial pagada por el cliente, separada del crédito bruto de los Productos (${formatCurrencyUSD(evaluation.itemsCreditUsd)}).`
          : "Calculado como Por cobrar Cashea anulado menos el crédito de los Productos devueltos."}
    </p>
  ) : undefined;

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
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs",
              cashDirectionStyle.strip,
            )}
          >
            <span className="font-medium">{evaluation.cashActionLabel}</span>
            <span className="data-value font-bold">
              {formatCurrencyUSD(evaluation.cashAmountUsd)}
              {evaluation.cashAmountVes !== null && !cashActionLabelVes && (
                <span className="ml-1.5 font-normal opacity-85">({formatCurrencyVES(evaluation.cashAmountVes)})</span>
              )}
            </span>
            {cashActionLabelVes && evaluation.cashAmountVes !== null && (
              <div className="border-border/50 flex w-full justify-between gap-2 border-t pt-1">
                <span className="font-medium">{cashActionLabelVes}</span>
                <span className="data-value font-bold">{formatCurrencyVES(evaluation.cashAmountVes)}</span>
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
          Factura <CasheaOrderInvoice order={order} />
        </>
      }
      headerExtra={<StepProgress current={step} />}
      description="Verifica el estado de la orden en Cashea antes de registrar la devolución o el cambio."
      dialogClassName="sm:max-w-2xl"
      avoidCloseFromOutsideClick={isSubmitting}
      avoidCloseFromEsc={isSubmitting}
      bodyClassName="custom-scrollbar flex flex-col gap-3.5 px-4 py-4 sm:px-5 [&>*]:shrink-0"
      footerClassName="px-4 py-3 sm:px-5"
      footer={footer}
    >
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
            vinculados. Verifica cuidadosamente los Productos que el cliente entrega ahora antes de confirmar.
          </p>
        </CasheaDialogWarning>
      )}

      {step === "status" ? (
        <>
          <CasheaOrderSummary
            order={order}
            label="Datos de la Orden Cashea"
            variant="card"
            heading="Datos de la orden"
            columns={2}
          />
          <RadioCardGroup
            label="¿Cuál es el estado de la orden en el panel de Cashea?"
            options={ORDER_STATUS_OPTIONS}
            value={orderStatus ?? ""}
            onValueChange={(value) => {
              if ((value === "live" || value === "canceled") && value !== orderStatus) {
                setOrderStatus(value);
                setEditedItems(null);
                setExchangeItems([]);
              }
            }}
            layout="stack"
            compact
            required
          />
        </>
      ) : step === "edit" ? (
        <>
          <CasheaOrderSummary
            order={order}
            label="Datos de la Orden Cashea"
            variant="card"
            heading="Datos de la orden"
            columns={2}
          />

          {orderStatus === "canceled" && (
            <RadioCardGroup
              label="Modalidad de devolución"
              options={RETURN_MODES}
              value={mode}
              onValueChange={(value) => {
                const nextMode = RETURN_MODES.find((option) => option.value === value);
                if (nextMode) setMode(nextMode.value);
              }}
              layout="stack"
              compact
            />
          )}

          {!saleLinesQuery.isPending && !saleLinesQuery.isError && evaluation.isAlteredFromOriginalSale && (
            <CasheaDialogWarning role="status">
              <p>
                Modificaste la lista de Productos respecto a la Venta original. El crédito se calculará con los
                renglones editados.
              </p>
            </CasheaDialogWarning>
          )}

          {evaluation.isFullRefundOfLiveOrder && (
            <CasheaDialogWarning role="status">
              <p>
                Reduce los Productos a devolver para registrar una devolución parcial o agrega Productos de salida para
                registrar un cambio.
              </p>
            </CasheaDialogWarning>
          )}

          {!saleLinesQuery.isPending && !saleLinesQuery.isError && evaluation.useOrderTotalCredit && (
            <CasheaDialogWarning role="status">
              <p>
                El total de la Orden Cashea (
                <strong className="data-value">{formatCurrencyUSD(order.total_usd)}</strong>) difiere del total de los
                Productos de la Venta (
                <strong className="data-value">{formatCurrencyUSD(evaluation.itemsCreditUsd)}</strong>
                ).
              </p>
              <p>
                Los renglones devueltos conservarán sus precios unitarios históricos y se aplicará un ajuste visible de{" "}
                <strong className="data-value">{formatSignedUsd(evaluation.orderTotalAdjustmentUsd)}</strong> al crédito
                total para cuadrar al centavo con la Inicial.
              </p>
            </CasheaDialogWarning>
          )}

          {saleLinesQuery.isPending ? (
            <div role="status" className="bg-card overflow-hidden rounded-md border">
              <div className="bg-muted/60 operational-label text-muted-foreground flex min-h-8 items-center border-b px-3">
                Productos a devolver
              </div>
              <div className="flex flex-col gap-2.5 p-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <span className="text-muted-foreground text-xs">Cargando productos de la venta…</span>
              </div>
            </div>
          ) : saleLinesQuery.isError ? (
            <CasheaDialogError onRetry={() => void saleLinesQuery.refetch()} isRetrying={saleLinesQuery.isFetching}>
              No pudimos cargar los productos de la venta original.
            </CasheaDialogError>
          ) : (
            <CasheaReturnItemsEditor
              items={returnedItems}
              onChange={setEditedItems}
              originalLines={originalLines}
              preserveHistoricalPrices={isLiveOrder}
              onRestore={editedItems !== null && originalLines.length > 0 ? () => setEditedItems(null) : undefined}
              onKeepItem={isReplacement ? keepItem : undefined}
              replacementItems={exchangeItems}
            />
          )}

          {(isLiveOrder || isReplacement) && (
            <CasheaReturnItemsEditor items={exchangeItems} onChange={setExchangeItems} isReplacement={isReplacement} />
          )}

          {isCasheaReplacement && (
            <div className="bg-card rounded-md border p-3">
              <CasheaOrderFormCard
                title="Nueva Orden Cashea"
                orderForm={replacementOrderForm}
                disabled={isSubmitting}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={noteId} className={COMPACT_FIELD_LABEL_CLASS_NAME}>
              {isLiveOrder ? "Nota (opcional)" : "Nota obligatoria"}
            </Label>
            <Textarea
              id={noteId}
              rows={2}
              placeholder="Explica el motivo de la operación"
              className="bg-card text-sm"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </>
      ) : (
        <>
          {submissionError && <CasheaDialogError>{submissionError}</CasheaDialogError>}

          <ConfirmationAmounts
            aria-label="Movimiento real en caja"
            details={[
              {
                label: "Crédito bruto de Productos",
                usd: evaluation.itemsCreditUsd,
                ves: evaluation.itemsCreditVes,
              },
              ...(evaluation.useOrderTotalCredit
                ? [
                    {
                      label: "Ajuste al total de la Orden Cashea",
                      usd: evaluation.orderTotalAdjustmentUsd,
                      ves: evaluation.orderTotalAdjustmentVes,
                    },
                    {
                      label: "Crédito total de la Devolución",
                      usd: evaluation.creditUsd,
                      ves: evaluation.creditVes,
                    },
                  ]
                : []),
              ...(isLiveOrder
                ? isExchange
                  ? [
                      {
                        label: "Total de Productos de salida",
                        usd: evaluation.exchangeTotalUsd,
                        ves: evaluation.exchangeTotalVes,
                      },
                    ]
                  : []
                : [
                    ...(isReplacement
                      ? [
                          {
                            label: "Inicial cobrada en la orden anterior",
                            usd: order.paid_today_usd,
                            ves: null,
                          },
                        ]
                      : []),
                    {
                      label:
                        order.initial_coupon_usd > 0
                          ? `Por cobrar Cashea anulado (Financiado + Cupón inicial ${formatCurrencyUSD(order.initial_coupon_usd)})`
                          : "Por cobrar Cashea anulado",
                      usd: evaluation.receivableUsd,
                      ves: evaluation.receivableVes,
                    },
                  ]),
              ...(newCashea
                ? [
                    {
                      label: "Inicial de la nueva Orden Cashea",
                      usd: newCashea.paid_today_usd,
                      ves: evaluation.newPaidTodayVes,
                    },
                  ]
                : replacementMode === "replace_cash"
                  ? [
                      {
                        label: "Nueva Venta de contado",
                        usd: evaluation.exchangeTotalUsd,
                        ves: evaluation.exchangeTotalVes,
                      },
                    ]
                  : []),
            ]}
            totalClassName={cn("text-sm leading-tight", cashDirectionStyle.row)}
            total={{
              label: evaluation.cashActionLabel,
              usd: evaluation.cashAmountUsd,
              ves: cashActionLabelVes ? null : evaluation.cashAmountVes,
            }}
            extraTotals={
              cashActionLabelVes && evaluation.cashAmountVes !== null
                ? [{ label: cashActionLabelVes, usd: null, ves: evaluation.cashAmountVes }]
                : []
            }
            footerNote={confirmFooterNote}
            rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
          />

          <ConfirmedCasheaReturnItems items={returnedItems} kind="entry" title="Productos a devolver" />
          {isExchange && (
            <ConfirmedCasheaReturnItems
              items={exchangeItems}
              kind="exit"
              title={isReplacement ? "Productos de la nueva Venta" : "Productos de salida"}
            />
          )}
          {newCashea && (
            <CasheaDialogSummary
              variant="card"
              heading="Nueva Orden Cashea"
              headingRight="USD"
              label="Nueva Orden Cashea"
              columns={2}
              rows={[
                { label: "N° de orden", value: <CasheaOrderNumber value={newCashea.order_number} /> },
                { label: "Factura", value: newCashea.invoice_number },
                { label: "Inicial", value: formatCurrencyUSD(newCashea.paid_today_usd) },
                { label: "Monto financiado", value: formatCurrencyUSD(newCashea.financed_usd), isKey: true },
              ]}
            />
          )}

          {note.trim() && (
            <div className="bg-muted/25 rounded-md border px-3 py-2 text-xs break-words whitespace-pre-wrap">
              <span className="text-muted-foreground font-medium">Nota: </span>
              {note.trim()}
            </div>
          )}

          {hasTodayCashClose && (
            <CasheaDialogWarning role="status">
              <p>
                Hoy ya tiene un Cierre de caja guardado. Al confirmar, recuerda actualizarlo en Cierres de caja para
                reflejar esta operación.
              </p>
            </CasheaDialogWarning>
          )}

          {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
        </>
      )}
    </ResponsiveModal>
  );
}

function ConfirmedCasheaReturnItems({
  items,
  kind,
  title,
}: {
  items: readonly CasheaReturnDraftItem[];
  kind: "entry" | "exit";
  title: string;
}) {
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <section className="bg-card overflow-hidden rounded-md border">
      <div className="bg-muted/60 flex min-h-8 items-center justify-between gap-2 border-b px-3">
        <div className="flex items-center gap-2">
          <ReturnMovementBadge kind={kind} />
          <h3 className="operational-label text-muted-foreground">{title}</h3>
        </div>
        <span className="tabular-value text-muted-foreground text-xs">
          {formatInteger(totalUnits)} {totalUnits === 1 ? "unidad" : "unidades"}
        </span>
      </div>
      <div className="custom-scrollbar overflow-auto text-xs sm:max-h-44 [&_td]:px-2 [&_td]:py-1.5 sm:[&_td]:px-3 [&_th]:py-1.5 max-sm:[&_th]:px-2">
        <ConfirmDialogLineTable
          header={
            <>
              <TableHead scope="col">Producto</TableHead>
              <TableHead scope="col" className="text-right">
                Cant.
              </TableHead>
              <TableHead scope="col" className="text-right">
                Precio unit.
              </TableHead>
              <TableHead scope="col" className="text-right">
                Importe USD
              </TableHead>
            </>
          }
        >
          {items.map((item) => (
            <ConfirmDialogLineRow key={`${item.productId}:${item.unitPriceUsd}`}>
              <td className="min-w-0 align-middle">
                <ModalProductIdentity code={item.code} description={item.description} />
              </td>
              <td className="tabular-value text-right align-middle font-semibold">{item.quantity}</td>
              <td className="data-value text-right align-middle whitespace-nowrap">
                {formatCurrencyUSD(item.unitPriceUsd)}
              </td>
              <td className="data-value text-right align-middle font-semibold whitespace-nowrap">
                {formatCurrencyUSD(getCasheaReturnLineTotalUsd(item))}
              </td>
            </ConfirmDialogLineRow>
          ))}
        </ConfirmDialogLineTable>
      </div>
    </section>
  );
}
