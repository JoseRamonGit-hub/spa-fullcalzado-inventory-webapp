import { Pen } from "lucide-react";
import { toast } from "sonner";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { Button } from "@/components/ui/button";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { formatCalendarDateString, formatCurrencyUSD, formatDateForBackend } from "@/utils/formatters";
import type { PendingIndividualOrder } from "../shared/cashea-order-actions";
import { requiredFieldOptions } from "@/utils/form-validators";
import { getCasheaOrderSignatureParts, isSameCasheaOrder, toCasheaOrderDraft } from "./cashea-order-draft";
import { useAdjustCasheaOrder } from "../data/use-cashea-mutations";
import { useConfirmableCasheaOrderForm } from "./use-cashea-order-form";
import { useCasheaSaleTotal } from "../data/use-cashea-queries";
import type { CasheaWeeklyReportOrder } from "../reconciliation/parse-cashea-weekly-report";
import { CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaOrderFormCard } from "./cashea-order-form-card";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import { CasheaOrderProducts } from "../shared/cashea-order-products";
import { useIdempotentRequestId } from "../shared/use-idempotent-request-id";

const ADJUST_ERROR_MESSAGE = "No se pudo ajustar la Orden Cashea. Revisa la conexión e intenta de nuevo.";
const ADJUST_MISMATCH_DESCRIPTION = "Ajustar la Orden Cashea no modifica la Venta ni agrega o recalcula un recargo.";

type AdjustCasheaOrderDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: PendingIndividualOrder;
  businessId?: string;
  reportOrder?: CasheaWeeklyReportOrder;
};

export function AdjustCasheaOrderDialog({
  isOpen,
  onOpenChange,
  order,
  businessId,
  reportOrder,
}: AdjustCasheaOrderDialogProps) {
  const saleTotalQuery = useCasheaSaleTotal(order.sale_id, isOpen, businessId);
  const saleTotalUsd = saleTotalQuery.data ?? null;
  const orderForm = useConfirmableCasheaOrderForm(saleTotalUsd, {
    initialDraft: toCasheaOrderDraft(order),
    resetOnOrderNumberChange: false,
    saleTotalToleranceCents: 0,
    onSubmit: adjustOrder,
  });
  const adjustMutation = useAdjustCasheaOrder(businessId);
  const { getRequestId, clearRequestId } = useIdempotentRequestId();
  const isPastSaleDate = Boolean(order.sale_date && order.sale_date < formatDateForBackend(new Date()));

  const adjustedOrder = orderForm.confirmedOrder;
  const adjustment =
    !saleTotalQuery.isPending &&
    !saleTotalQuery.isError &&
    adjustedOrder &&
    orderForm.note &&
    !isSameCasheaOrder(adjustedOrder, order)
      ? { orderId: order.id, order: adjustedOrder, note: orderForm.note }
      : null;

  async function adjustOrder() {
    if (!adjustment) return;
    const receipt = await adjustMutation.mutateAsync({
      ...adjustment,
      requestId: getRequestId([adjustment.orderId, ...getCasheaOrderSignatureParts(adjustment.order), adjustment.note]),
    });
    clearRequestId();
    toast.success(
      receipt.has_pending_discrepancy
        ? "Orden Cashea ajustada con discrepancia pendiente de revisión"
        : "Orden Cashea ajustada",
    );
    onOpenChange(false);
  }

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      businessId={businessId}
      title={
        <>
          Ajustar orden Cashea <CasheaOrderNumber value={order.order_number} />
        </>
      }
      media={
        <CasheaBadgedLogo
          badgeIcon={<Pen strokeWidth={2.5} aria-hidden="true" />}
          badgeClassName="bg-exchange text-exchange-foreground [&_svg]:size-2.5"
        />
      }
      confirmLabel="Guardar ajuste"
      pendingLabel="Guardando..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, ADJUST_ERROR_MESSAGE)}
      isSubmissionPending={adjustMutation.isPending}
      onConfirmSubmit={() => orderForm.form.handleSubmit()}
      confirmDisabled={!adjustment}
    >
      <section className="bg-card overflow-hidden rounded-md border">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2 text-sm">
          <div>
            Total de la venta{" "}
            <strong className="data-value ml-1">{saleTotalUsd === null ? "—" : formatCurrencyUSD(saleTotalUsd)}</strong>
          </div>
          <span className="text-muted-foreground text-xs">{formatCalendarDateString(order.sale_date)}</span>
        </div>
        {saleTotalQuery.isError && (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/8 text-destructive flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-xs"
          >
            <span>No pudimos cargar el total de la venta.</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={saleTotalQuery.isFetching}
              onClick={() => void saleTotalQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        )}
        <div className="custom-scrollbar max-h-44 overflow-y-auto">
          <CasheaOrderProducts saleId={order.sale_id} businessId={businessId} isOpen={isOpen} />
        </div>
      </section>

      {isPastSaleDate && (
        <CasheaDialogWarning>El Cierre de caja guardado de esa fecha no se recalculará.</CasheaDialogWarning>
      )}

      {reportOrder && (
        <div className="bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-xs">
          <span className="font-medium">Reporte semanal Cashea</span>
          <span>
            Total <strong className="data-value">{formatCurrencyUSD(reportOrder.totalUsd)}</strong>
          </span>
          <span>
            Monto financiado <strong className="data-value">{formatCurrencyUSD(reportOrder.financedUsd)}</strong>
          </span>
        </div>
      )}
      <CasheaOrderFormCard
        showLogo={false}
        editableCoupon
        orderForm={orderForm}
        disabled={adjustMutation.isPending}
        mismatchDescription={ADJUST_MISMATCH_DESCRIPTION}
      />

      <orderForm.form.AppField name="note" {...requiredFieldOptions("Escribe una nota para el ajuste")}>
        {(field) => (
          <field.TextareaField
            label="Nota"
            placeholder="Explica qué se corrige"
            rows={3}
            disabled={adjustMutation.isPending}
            compact
          />
        )}
      </orderForm.form.AppField>
    </ModalConfirmDialog>
  );
}
