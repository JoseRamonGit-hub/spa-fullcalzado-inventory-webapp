import { useId, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { ConfirmationAmounts } from "@/components/modals/shared/confirmation-amounts";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ConfirmDialogTableSection,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { useModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { TableHead } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCashCloses } from "@/features/cash-closes/hooks/useCashCloseQueries";
import { useSaleLines } from "@/features/transactions/hooks/useTransactionQueries";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatDateForBackend, formatInteger } from "@/utils/formatters";
import {
  buildInitialCasheaReturnItems,
  evaluateCasheaReturnDraft,
  getCasheaReturnLineTotalUsd,
  priceCasheaReturnItem,
  type CasheaReturnCashDirection,
  type CasheaReturnDraftItem,
  type CasheaReturnOrderStatus,
  type CasheaReturnOriginalLine,
} from "../cashea-return-draft";
import { useProcessCasheaReturn, useProcessLiveCasheaReturn } from "../hooks/useCasheaMutations";
import { useCasheaSaleReturns } from "../hooks/useCasheaQueries";
import { CasheaDialogSummary, CasheaDialogWarning, CasheaOrderInvoice } from "./cashea-dialog-summary";
import { CasheaReturnItemsEditor } from "./cashea-return-items-editor";

const SUBMIT_ERROR_MESSAGE = "No se pudo registrar la operación. Revisa la conexión e intenta de nuevo.";

const CASH_DIRECTION_STYLES: Record<CasheaReturnCashDirection, { box: string; text: string }> = {
  refund_to_customer: {
    box: "border-destructive/35 bg-destructive/8 text-destructive",
    text: "text-destructive",
  },
  collect_from_customer: {
    box: "border-success/35 bg-success/8 text-success",
    text: "text-success",
  },
  even: {
    box: "border-border bg-muted/40 text-foreground",
    text: "text-foreground",
  },
};

type CasheaReturnStep = "status" | "edit" | "confirm";

export type CasheaReturnCompletedInfo = {
  orderId: string;
  hasTodayCashClose: boolean;
};

type CasheaReturnDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: CasheaOrder;
  onCompleted?: (info: CasheaReturnCompletedInfo) => void;
};

function formatSignedUsd(amount: number) {
  if (amount > 0) return `+${formatCurrencyUSD(amount)}`;
  if (amount < 0) return `-${formatCurrencyUSD(Math.abs(amount))}`;
  return formatCurrencyUSD(0);
}

export function CasheaReturnDialog({ isOpen, onOpenChange, order, onCompleted }: CasheaReturnDialogProps) {
  const noteId = useId();
  const statusId = useId();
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
  const [orderStatus, setOrderStatus] = useState<CasheaReturnOrderStatus>();
  const [editedItems, setEditedItems] = useState<CasheaReturnDraftItem[] | null>(null);
  const [exchangeItems, setExchangeItems] = useState<CasheaReturnDraftItem[]>([]);
  const [note, setNote] = useState("");
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const isLiveOrder = orderStatus === "live";
  const returnedItems = editedItems ?? buildInitialCasheaReturnItems(originalLines, isLiveOrder);
  const isExchange = isLiveOrder && exchangeItems.length > 0;
  const priorReturns = priorReturnsQuery.data ?? [];
  const hasTodayCashClose = (todayCashClosesQuery.data?.length ?? 0) > 0;

  const evaluation = evaluateCasheaReturnDraft({
    order,
    originalLines,
    returnedItems,
    exchangeItems: isLiveOrder ? exchangeItems : undefined,
    orderStatus,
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

    try {
      if (isLiveOrder) {
        const priceItem = (item: CasheaReturnDraftItem) => priceCasheaReturnItem(item, exchangeRate.value);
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
          mode: "full_refund",
          returnedItems: returnedItems.map((item) => ({
            product_id: item.productId,
            quantity: item.quantity,
          })),
          exchangeRate: exchangeRate.value,
          note: note.trim(),
          useOrderTotalCredit: evaluation.useOrderTotalCredit,
        });
      }

      toast.success(isExchange ? "Cambio Cashea registrado" : "Devolución Cashea registrada");
      onCompleted?.({ orderId: order.id, hasTodayCashClose });
      onOpenChange(false);
    } catch (error) {
      setSubmissionError(getBusinessRuleErrorMessage(error, SUBMIT_ERROR_MESSAGE));
    }
  };

  const cashDirectionStyle = CASH_DIRECTION_STYLES[evaluation.cashDirection];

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
      title={`Devolución / Cambio · Orden ${order.order_number}`}
      description="Verifica el estado de la orden en Cashea antes de registrar la devolución o el cambio."
      dialogClassName="sm:max-w-2xl"
      avoidCloseFromOutsideClick={isSubmitting}
      avoidCloseFromEsc={isSubmitting}
      bodyClassName="custom-scrollbar flex flex-col gap-4 py-4"
      footer={footer}
    >
      {priorReturnsQuery.isError && (
        <CasheaDialogWarning role="status">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>No pudimos verificar si existen devoluciones previas vinculadas a esta Venta.</p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={priorReturnsQuery.isFetching}
              onClick={() => void priorReturnsQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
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
        <FieldSet>
          <FieldLegend id={statusId} variant="label">
            ¿Cuál es el estado de la orden en el panel de Cashea?
          </FieldLegend>
          <RadioGroup
            aria-labelledby={statusId}
            required
            value={orderStatus ?? ""}
            onValueChange={(value) => {
              if ((value === "live" || value === "canceled") && value !== orderStatus) {
                setOrderStatus(value);
                setEditedItems(null);
              }
            }}
          >
            <Field orientation="horizontal">
              <RadioGroupItem id={`${statusId}-live`} value="live" />
              <FieldLabel htmlFor={`${statusId}-live`}>La orden sigue vigente en Cashea</FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <RadioGroupItem id={`${statusId}-canceled`} value="canceled" />
              <FieldLabel htmlFor={`${statusId}-canceled`}>La orden se canceló en Cashea</FieldLabel>
            </Field>
          </RadioGroup>
        </FieldSet>
      ) : step === "edit" ? (
        <>
          <CasheaDialogSummary
            label="Datos de la Orden Cashea"
            rows={[
              { label: "Factura", value: <CasheaOrderInvoice order={order} /> },
              { label: "Total de la orden", value: formatCurrencyUSD(order.total_usd) },
              { label: "Inicial", value: formatCurrencyUSD(order.paid_today_usd) },
              { label: "Monto financiado", value: formatCurrencyUSD(order.financed_usd) },
              ...(order.initial_coupon_usd > 0
                ? [{ label: "Cupón de cuota inicial", value: formatCurrencyUSD(order.initial_coupon_usd) }]
                : []),
              { label: "Por cobrar Cashea", value: formatCurrencyUSD(evaluation.receivableUsd), isKey: true },
            ]}
          />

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
            <p role="status" className="text-muted-foreground rounded-md border px-3 py-4 text-center text-xs">
              Cargando productos de la venta…
            </p>
          ) : saleLinesQuery.isError ? (
            <div
              role="alert"
              className="border-destructive/30 bg-destructive/8 text-destructive flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
            >
              <span>No pudimos cargar los productos de la venta original.</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={saleLinesQuery.isFetching}
                onClick={() => void saleLinesQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : (
            <CasheaReturnItemsEditor
              items={returnedItems}
              onChange={setEditedItems}
              originalLines={originalLines}
              preserveHistoricalPrices={isLiveOrder}
              onRestore={editedItems !== null && originalLines.length > 0 ? () => setEditedItems(null) : undefined}
            />
          )}
          {isLiveOrder && <CasheaReturnItemsEditor items={exchangeItems} onChange={setExchangeItems} />}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={noteId} className="text-xs font-medium">
              {isLiveOrder ? "Nota (opcional)" : "Nota obligatoria"}
            </Label>
            <Textarea
              id={noteId}
              rows={2}
              placeholder="Explica el motivo de la operación"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs",
              cashDirectionStyle.box,
            )}
          >
            <span className="font-medium">{evaluation.cashActionLabel}</span>
            <span className="data-value font-bold">
              {formatCurrencyUSD(evaluation.cashAmountUsd)}
              {evaluation.cashAmountVes !== null && (
                <span className="ml-1.5 font-normal opacity-85">({formatCurrencyVES(evaluation.cashAmountVes)})</span>
              )}
            </span>
          </div>

          {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
        </>
      ) : (
        <>
          {submissionError && (
            <div
              role="alert"
              className="border-destructive/30 bg-destructive/8 text-destructive rounded-md border px-3 py-2 text-xs font-medium"
            >
              {submissionError}
            </div>
          )}

          <section
            aria-label="Movimiento real en caja"
            className={cn("flex flex-col gap-1 rounded-lg border px-4 py-3", cashDirectionStyle.box)}
          >
            <p className="text-xs font-semibold tracking-wide uppercase">{evaluation.cashActionLabel}</p>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="data-value text-2xl font-bold">{formatCurrencyUSD(evaluation.cashAmountUsd)}</p>
              <p className="data-value text-base font-semibold">
                {evaluation.cashAmountVes === null ? "—" : formatCurrencyVES(evaluation.cashAmountVes)}
              </p>
            </div>
            <p className="text-xs opacity-90">
              {isLiveOrder
                ? "La Orden Cashea sigue vigente y Cashea mantiene el saldo por pagar al Negocio."
                : evaluation.matchesOriginalSale
                  ? order.initial_coupon_usd > 0
                    ? `Corresponde a la Inicial pagada por el cliente (excluye el Monto financiado de ${formatCurrencyUSD(order.financed_usd)} y el Cupón de cuota inicial de ${formatCurrencyUSD(order.initial_coupon_usd)}).`
                    : `Corresponde a la Inicial pagada por el cliente, separada del crédito bruto de los Productos (${formatCurrencyUSD(evaluation.itemsCreditUsd)}).`
                  : "Calculado como Por cobrar Cashea anulado menos el crédito de los Productos devueltos."}
            </p>
          </section>

          <ConfirmationAmounts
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
                    {
                      label:
                        order.initial_coupon_usd > 0
                          ? `Por cobrar Cashea anulado (Financiado + Cupón inicial ${formatCurrencyUSD(order.initial_coupon_usd)})`
                          : "Por cobrar Cashea anulado",
                      usd: evaluation.receivableUsd,
                      ves: evaluation.receivableVes,
                    },
                  ]),
            ]}
            totalClassName={cn("text-sm leading-tight", cashDirectionStyle.text)}
            total={{
              label: evaluation.cashActionLabel,
              usd: evaluation.cashAmountUsd,
              ves: evaluation.cashAmountVes,
            }}
            rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
          />

          <ConfirmedCasheaReturnItems items={returnedItems} productLabel="Producto devuelto" />
          {isExchange && <ConfirmedCasheaReturnItems items={exchangeItems} productLabel="Producto de salida" />}

          {note.trim() && (
            <p className="text-xs break-words whitespace-pre-wrap">
              <span className="text-muted-foreground">Nota: </span>
              {note.trim()}
            </p>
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
  productLabel,
}: {
  items: readonly CasheaReturnDraftItem[];
  productLabel: string;
}) {
  return (
    <ConfirmDialogTableSection className="bg-card border-border/80 sm:max-h-44">
      <ConfirmDialogLineTable
        header={
          <>
            <TableHead scope="col">{productLabel}</TableHead>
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
    </ConfirmDialogTableSection>
  );
}
