import { useId, useState } from "react";
import { ArrowLeft, Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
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
import { ProductSearch } from "@/components/product-search";
import type { ProductSearchResult } from "@/components/product-search/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TableHead } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useCashCloses } from "@/features/cash-closes/hooks/useCashCloseQueries";
import { useSaleLines } from "@/features/transactions/hooks/useTransactionQueries";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatDateForBackend, formatInteger } from "@/utils/formatters";
import {
  addProductToCasheaReturnItems,
  buildInitialCasheaReturnItems,
  evaluateCasheaReturnDraft,
  getCasheaReturnLineTotalUsd,
  removeCasheaReturnItem,
  resolveCasheaReturnItemPrice,
  updateCasheaReturnItemQuantity,
  type CasheaReturnCashDirection,
  type CasheaReturnDraftItem,
  type CasheaReturnOriginalLine,
} from "../cashea-return-draft";
import { useProcessCasheaReturn } from "../hooks/useCasheaMutations";
import { useCasheaSaleReturns } from "../hooks/useCasheaQueries";
import { CasheaDialogSummary, CasheaDialogWarning, CasheaOrderInvoice } from "./cashea-dialog-summary";

const SUBMIT_ERROR_MESSAGE = "No se pudo registrar la devolución Cashea. Revisa la conexión e intenta de nuevo.";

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

type CasheaReturnStep = "edit" | "confirm";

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
  const addQtyId = useId();
  const today = formatDateForBackend(new Date());

  const exchangeRate = useModalExchangeRate();
  const saleLinesQuery = useSaleLines(order.sale_id, { enabled: isOpen });
  const priorReturnsQuery = useCasheaSaleReturns(order.sale_id, isOpen);
  const todayCashClosesQuery = useCashCloses({ from: today, to: today }, { enabled: isOpen });
  const processMutation = useProcessCasheaReturn();

  const originalLines: CasheaReturnOriginalLine[] = (saleLinesQuery.data ?? []).map((line) => ({
    productId: line.product_id,
    code: line.products?.code ?? "",
    description: line.products?.description ?? "Producto sin descripción",
    quantity: line.quantity,
    priceUsd: line.price_usd,
  }));
  const initialItems = buildInitialCasheaReturnItems(originalLines);

  const [step, setStep] = useState<CasheaReturnStep>("edit");
  const [editedItems, setEditedItems] = useState<CasheaReturnDraftItem[] | null>(null);
  const [note, setNote] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null);
  const [addQuantity, setAddQuantity] = useState("1");
  const [addError, setAddError] = useState<string | null>(null);
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const returnedItems = editedItems ?? initialItems;
  const priorReturns = priorReturnsQuery.data ?? [];
  const hasTodayCashClose = (todayCashClosesQuery.data?.length ?? 0) > 0;

  const evaluation = evaluateCasheaReturnDraft({
    order,
    originalLines,
    returnedItems,
    exchangeRate: exchangeRate.isReady ? exchangeRate.value : null,
    note,
    priorReturnsCount: priorReturns.length,
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && processMutation.isPending) return;
    onOpenChange(nextOpen);
  };

  const handleAddProduct = () => {
    if (!selectedProduct) return;
    const parsedQty = Number.parseInt(addQuantity, 10);
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setAddError("Ingresa una cantidad válida mayor a 0.");
      return;
    }

    const resolved = resolveCasheaReturnItemPrice(
      { id: selectedProduct.id, priceUsd: selectedProduct.price_usd },
      originalLines,
    );
    if (resolved.unitPriceUsd <= 0) {
      setAddError("El producto seleccionado debe tener un precio positivo.");
      return;
    }

    setEditedItems(
      addProductToCasheaReturnItems(
        returnedItems,
        {
          id: selectedProduct.id,
          code: selectedProduct.code,
          description: selectedProduct.description,
          priceUsd: selectedProduct.price_usd,
        },
        parsedQty,
        originalLines,
      ),
    );
    setSelectedProduct(null);
    setAddQuantity("1");
    setAddError(null);
  };

  const handleQuantityChange = (productId: string, nextQuantity: number) => {
    setEditedItems(updateCasheaReturnItemQuantity(returnedItems, productId, nextQuantity));
  };

  const handleRemoveItem = (productId: string) => {
    setEditedItems(removeCasheaReturnItem(returnedItems, productId));
  };

  const handleSubmit = async () => {
    if (!evaluation.canSubmit || processMutation.isPending) return;
    setSubmissionError(null);

    try {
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

      toast.success("Devolución Cashea registrada");
      onCompleted?.({ orderId: order.id, hasTodayCashClose });
      onOpenChange(false);
    } catch (error) {
      setSubmissionError(getBusinessRuleErrorMessage(error, SUBMIT_ERROR_MESSAGE));
    }
  };

  const cashDirectionStyle = CASH_DIRECTION_STYLES[evaluation.cashDirection];

  const footer =
    step === "edit" ? (
      <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
          Cancelar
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
          disabled={processMutation.isPending}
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
          disabled={!evaluation.canSubmit || processMutation.isPending}
          onClick={() => void handleSubmit()}
        >
          {processMutation.isPending ? "Registrando devolución..." : "Confirmar devolución"}
        </Button>
      </div>
    );

  return (
    <ResponsiveModal
      open={isOpen}
      onOpenChange={handleOpenChange}
      title={`Devolución / Cambio · Orden ${order.order_number}`}
      description="Registra la devolución total y anula la Orden Cashea de forma atómica."
      dialogClassName="sm:max-w-2xl"
      avoidCloseFromOutsideClick={processMutation.isPending}
      avoidCloseFromEsc={processMutation.isPending}
      bodyClassName="custom-scrollbar flex flex-col gap-4 py-4"
      footer={footer}
    >
      {step === "edit" ? (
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

          {!saleLinesQuery.isPending && !saleLinesQuery.isError && evaluation.isAlteredFromOriginalSale && (
            <CasheaDialogWarning role="status">
              <p>
                Modificaste la lista de Productos respecto a la Venta original. El crédito se calculará con los
                renglones editados (sin ajuste automático al total de la Orden Cashea).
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

          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Productos a devolver</h3>
              {editedItems !== null && evaluation.isAlteredFromOriginalSale && originalLines.length > 0 && (
                <Button type="button" variant="ghost" size="xs" onClick={() => setEditedItems(null)}>
                  <RotateCcw data-icon="inline-start" aria-hidden="true" />
                  Restaurar originales
                </Button>
              )}
            </div>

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
            ) : returnedItems.length === 0 ? (
              <p className="text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs">
                No hay productos en la devolución. Agrega al menos un producto o restaura los de la venta original.
              </p>
            ) : (
              <ConfirmDialogTableSection className="bg-card border-border/80">
                <ConfirmDialogLineTable
                  header={
                    <>
                      <TableHead scope="col">Producto</TableHead>
                      <TableHead scope="col" className="text-right">
                        Precio unit.
                      </TableHead>
                      <TableHead scope="col" className="text-center">
                        Cantidad
                      </TableHead>
                      <TableHead scope="col" className="text-right">
                        Subtotal
                      </TableHead>
                      <TableHead scope="col" className="w-9">
                        <span className="sr-only">Quitar</span>
                      </TableHead>
                    </>
                  }
                >
                  {returnedItems.map((item) => {
                    const lineTotalUsd = getCasheaReturnLineTotalUsd(item);
                    return (
                      <ConfirmDialogLineRow key={item.productId}>
                        <td className="min-w-0 align-middle">
                          <ModalProductIdentity code={item.code} description={item.description} />
                          <Badge variant="outline" className="mt-1 text-[10px] font-normal">
                            {item.priceSource === "historical" ? "Precio histórico" : "Precio catálogo"}
                          </Badge>
                        </td>
                        <td className="data-value text-right align-middle whitespace-nowrap">
                          {formatCurrencyUSD(item.unitPriceUsd)}
                        </td>
                        <td className="align-middle whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-xs"
                              aria-label={`Disminuir cantidad de ${item.code}`}
                              disabled={item.quantity <= 1}
                              onClick={() => handleQuantityChange(item.productId, item.quantity - 1)}
                            >
                              <Minus aria-hidden="true" />
                            </Button>
                            <span
                              aria-label={`Cantidad de ${item.code}`}
                              className="tabular-value inline-block min-w-6 text-center font-semibold"
                            >
                              {item.quantity}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-xs"
                              aria-label={`Aumentar cantidad de ${item.code}`}
                              onClick={() => handleQuantityChange(item.productId, item.quantity + 1)}
                            >
                              <Plus aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                        <td className="data-value text-right align-middle font-semibold whitespace-nowrap">
                          {formatCurrencyUSD(lineTotalUsd)}
                        </td>
                        <td className="text-right align-middle">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Quitar ${item.code}`}
                            onClick={() => handleRemoveItem(item.productId)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </td>
                      </ConfirmDialogLineRow>
                    );
                  })}
                </ConfirmDialogLineTable>
              </ConfirmDialogTableSection>
            )}

            <div className="bg-muted/25 flex flex-col gap-2 rounded-md border p-2.5">
              <p className="text-muted-foreground text-xs font-medium">
                Agregar producto (conserva precio histórico si era de la venta original; usa catálogo si es distinto)
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <ProductSearch
                    value={selectedProduct?.id ?? ""}
                    onChange={(product) => {
                      setSelectedProduct(product);
                      setAddError(null);
                    }}
                    options={{ showPrice: true, allowInactive: true, requireStock: false }}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="w-20">
                    <Label htmlFor={addQtyId} className="sr-only">
                      Cantidad a agregar
                    </Label>
                    <Input
                      id={addQtyId}
                      type="number"
                      min={1}
                      step={1}
                      aria-label="Cantidad a agregar"
                      value={addQuantity}
                      onChange={(event) => {
                        setAddQuantity(event.target.value);
                        setAddError(null);
                      }}
                      className="h-8 text-sm tabular-nums"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8"
                    disabled={!selectedProduct}
                    onClick={handleAddProduct}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    Agregar
                  </Button>
                </div>
              </div>
              {addError && (
                <p role="alert" className="text-destructive text-xs">
                  {addError}
                </p>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={noteId} className="text-xs font-medium">
              Nota obligatoria
            </Label>
            <Textarea
              id={noteId}
              rows={2}
              placeholder="Explica el motivo de la devolución"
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
              {evaluation.matchesOriginalSale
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
              {
                label:
                  order.initial_coupon_usd > 0
                    ? `Por cobrar Cashea anulado (Financiado + Cupón inicial ${formatCurrencyUSD(order.initial_coupon_usd)})`
                    : "Por cobrar Cashea anulado",
                usd: evaluation.receivableUsd,
                ves: evaluation.receivableVes,
              },
            ]}
            totalClassName={cn("text-sm leading-tight", cashDirectionStyle.text)}
            total={{
              label: evaluation.cashActionLabel,
              usd: evaluation.cashAmountUsd,
              ves: evaluation.cashAmountVes,
            }}
            rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
          />

          <ConfirmDialogTableSection className="bg-card border-border/80 sm:max-h-44">
            <ConfirmDialogLineTable
              header={
                <>
                  <TableHead scope="col">Producto devuelto</TableHead>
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
              {returnedItems.map((item) => (
                <ConfirmDialogLineRow key={item.productId}>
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

          <p className="text-xs break-words whitespace-pre-wrap">
            <span className="text-muted-foreground">Nota: </span>
            {note.trim()}
          </p>

          {hasTodayCashClose && (
            <CasheaDialogWarning role="status">
              <p>
                Hoy ya tiene un Cierre de caja guardado. Al confirmar, recuerda actualizarlo en Cierres de caja para
                reflejar esta devolución Cashea.
              </p>
            </CasheaDialogWarning>
          )}

          {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
        </>
      )}
    </ResponsiveModal>
  );
}
