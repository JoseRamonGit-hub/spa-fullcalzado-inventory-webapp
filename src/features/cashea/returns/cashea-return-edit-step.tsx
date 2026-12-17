import { useId } from "react";
import { COMPACT_FIELD_LABEL_CLASS_NAME } from "@/components/forms/field-wrapper";
import { Label } from "@/components/ui/label";
import { RadioCardGroup, type RadioCardOption } from "@/components/ui/radio-card-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { CasheaOrder, CasheaReturnMode } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { CasheaOrderFormCard } from "../order-form/cashea-order-form-card";
import type { ConfirmableCasheaOrderFormApi } from "../order-form/use-cashea-order-form";
import { CasheaDialogError, CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import type {
  CasheaReturnDraftItem,
  CasheaReturnDraftEvaluation,
  CasheaReturnOrderStatus,
  CasheaReturnOriginalLine,
} from "./cashea-return-draft";
import { CasheaReturnItemsEditor } from "./cashea-return-items-editor";

const RETURN_MODES = [
  { value: "full_refund", label: "Devolución total" },
  { value: "replace_cash", label: "Cambio o devolución parcial pagando diferencia de contado" },
  { value: "replace_cashea", label: "Cambio o devolución parcial con una nueva Orden Cashea" },
] as const satisfies readonly (RadioCardOption & { value: CasheaReturnMode })[];

function formatSignedUsd(amount: number) {
  if (amount > 0) return `+${formatCurrencyUSD(amount)}`;
  if (amount < 0) return `-${formatCurrencyUSD(Math.abs(amount))}`;
  return formatCurrencyUSD(0);
}

export function CasheaReturnOrderContextStrip({ order, isLiveOrder }: { order: CasheaOrder; isLiveOrder: boolean }) {
  return (
    <div className="-mx-4 -mt-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2 text-xs sm:-mx-5 sm:px-5">
      <span className="text-foreground font-medium">
        {isLiveOrder ? "Orden vigente en Cashea" : "Orden cancelada en Cashea"}
      </span>
      <dl
        aria-label="Resumen de la orden"
        className="text-muted-foreground divide-border/70 flex flex-wrap items-baseline gap-y-0.5 divide-x"
      >
        <div className="inline-flex items-baseline gap-1 pr-2.5">
          <dt>Total</dt>
          <dd className="data-value text-foreground font-medium">{formatCurrencyUSD(order.total_usd)}</dd>
        </div>
        <div className="inline-flex items-baseline gap-1 px-2.5">
          <dt>Inicial</dt>
          <dd className="data-value text-foreground font-medium">{formatCurrencyUSD(order.paid_today_usd)}</dd>
        </div>
        <div className={cn("inline-flex items-baseline gap-1", order.initial_coupon_usd > 0 ? "px-2.5" : "pl-2.5")}>
          <dt>Financiado</dt>
          <dd className="data-value text-foreground font-semibold">{formatCurrencyUSD(order.financed_usd)}</dd>
        </div>
        {order.initial_coupon_usd > 0 && (
          <div className="inline-flex items-baseline gap-1 pl-2.5">
            <dt>Cupón inicial</dt>
            <dd className="data-value text-foreground font-medium">{formatCurrencyUSD(order.initial_coupon_usd)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

type CasheaReturnEditStepProps = {
  order: CasheaOrder;
  orderStatus: CasheaReturnOrderStatus | undefined;
  isLiveOrder: boolean;
  isReplacement: boolean;
  isCasheaReplacement: boolean;
  mode: CasheaReturnMode;
  onModeChange: (mode: CasheaReturnMode) => void;
  evaluation: CasheaReturnDraftEvaluation;
  totalOriginalUnits: number;
  originalLines: CasheaReturnOriginalLine[];
  returnedItems: CasheaReturnDraftItem[];
  editedItems: CasheaReturnDraftItem[] | null;
  onEditedItemsChange: (items: CasheaReturnDraftItem[] | null) => void;
  isReturnEditorOpen: boolean;
  requiresDirectReturnEditing: boolean;
  onEditingReturnedItemsChange: (isOpen: boolean) => void;
  showKeepAction: boolean;
  onKeepItem: (item: CasheaReturnDraftItem) => void;
  exchangeItems: CasheaReturnDraftItem[];
  onExchangeItemsChange: (items: CasheaReturnDraftItem[]) => void;
  replacementOrderForm: ConfirmableCasheaOrderFormApi;
  note: string;
  onNoteChange: (note: string) => void;
  isSubmitting: boolean;
  saleLinesPending: boolean;
  saleLinesError: boolean;
  saleLinesFetching: boolean;
  onRetrySaleLines: () => void;
};

export function CasheaReturnEditStep({
  order,
  orderStatus,
  isLiveOrder,
  isReplacement,
  isCasheaReplacement,
  mode,
  onModeChange,
  evaluation,
  totalOriginalUnits,
  originalLines,
  returnedItems,
  editedItems,
  onEditedItemsChange,
  isReturnEditorOpen,
  requiresDirectReturnEditing,
  onEditingReturnedItemsChange,
  showKeepAction,
  onKeepItem,
  exchangeItems,
  onExchangeItemsChange,
  replacementOrderForm,
  note,
  onNoteChange,
  isSubmitting,
  saleLinesPending,
  saleLinesError,
  saleLinesFetching,
  onRetrySaleLines,
}: CasheaReturnEditStepProps) {
  const noteId = useId();

  return (
    <>
      {orderStatus === "canceled" && (
        <RadioCardGroup
          label="Modalidad"
          variant="list"
          options={RETURN_MODES}
          value={mode}
          onValueChange={(value) => {
            const nextMode = RETURN_MODES.find((option) => option.value === value);
            if (nextMode) onModeChange(nextMode.value);
          }}
          compact
        />
      )}

      {!saleLinesPending && !saleLinesError && evaluation.isAlteredFromOriginalSale && (
        <CasheaDialogWarning role="status">
          <p>
            Modificaste la lista de Productos respecto a la Venta original. El crédito se calculará con los renglones
            editados.
          </p>
        </CasheaDialogWarning>
      )}

      {evaluation.isFullRefundOfLiveOrder && (
        <CasheaDialogWarning role="status">
          <p>
            {totalOriginalUnits > 1
              ? "Reduce los Productos a devolver para registrar una devolución parcial o agrega productos en Nueva compra para registrar un cambio."
              : "Agrega los productos en Nueva compra para registrar un cambio."}
          </p>
        </CasheaDialogWarning>
      )}

      {!saleLinesPending && !saleLinesError && evaluation.useOrderTotalCredit && (
        <CasheaDialogWarning role="status">
          <p>
            El total de la Orden Cashea (<strong className="data-value">{formatCurrencyUSD(order.total_usd)}</strong>)
            difiere del total de los Productos de la Venta (
            <strong className="data-value">{formatCurrencyUSD(evaluation.itemsCreditUsd)}</strong>
            ). Se aplicará un ajuste de{" "}
            <strong className="data-value">{formatSignedUsd(evaluation.orderTotalAdjustmentUsd)}</strong> para cuadrar
            con la Inicial.
          </p>
        </CasheaDialogWarning>
      )}

      {saleLinesPending ? (
        <div role="status" className="bg-card overflow-hidden rounded-md border">
          <div className="bg-muted/50 operational-label text-muted-foreground flex min-h-8 items-center border-b px-3">
            Productos a devolver
          </div>
          <div className="flex flex-col gap-2.5 p-3">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <span className="text-muted-foreground text-xs">Cargando productos de la venta…</span>
          </div>
        </div>
      ) : saleLinesError ? (
        <CasheaDialogError onRetry={onRetrySaleLines} isRetrying={saleLinesFetching}>
          No pudimos cargar los productos de la venta original.
        </CasheaDialogError>
      ) : (
        <CasheaReturnItemsEditor
          items={returnedItems}
          onChange={onEditedItemsChange}
          originalLines={originalLines}
          preserveHistoricalPrices={isLiveOrder}
          isEditing={isReturnEditorOpen}
          onEditingChange={requiresDirectReturnEditing ? undefined : onEditingReturnedItemsChange}
          onRestore={editedItems !== null && originalLines.length > 0 ? () => onEditedItemsChange(null) : undefined}
          onKeepItem={showKeepAction ? onKeepItem : undefined}
          replacementItems={exchangeItems}
        />
      )}

      {(isLiveOrder || isReplacement) && (
        <CasheaReturnItemsEditor items={exchangeItems} onChange={onExchangeItemsChange} />
      )}

      {isCasheaReplacement && (
        <div className="bg-card rounded-md border p-3.5">
          <CasheaOrderFormCard title="Nueva Orden Cashea" orderForm={replacementOrderForm} disabled={isSubmitting} />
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
          onChange={(event) => onNoteChange(event.target.value)}
        />
      </div>
    </>
  );
}
