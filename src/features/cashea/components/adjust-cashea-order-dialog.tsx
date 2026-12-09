import { Pen } from "lucide-react";
import { toast } from "sonner";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { Button } from "@/components/ui/button";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD, formatDateForBackend } from "@/utils/formatters";
import { requiredFieldOptions } from "@/utils/form-validators";
import { isSameCasheaOrder, toCasheaOrderDraft } from "../cashea-order-draft";
import { useAdjustCasheaOrder } from "../hooks/useCasheaMutations";
import { useConfirmableCasheaOrderForm } from "../hooks/useCasheaOrderForm";
import { useCasheaSaleTotal } from "../hooks/useCasheaQueries";
import { CasheaDialogWarning } from "./cashea-dialog-summary";
import { CasheaBadgedLogo } from "./cashea-logo-icon";
import { CasheaOrderFormCard } from "./cashea-order-form-card";
import { CasheaOrderNumber } from "./cashea-order-primitives";
import { CasheaOrderProducts } from "./cashea-order-products";

const ADJUST_ERROR_MESSAGE = "No se pudo ajustar la Orden Cashea. Revisa la conexión e intenta de nuevo.";

type AdjustCasheaOrderDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: CasheaOrder;
};

export function AdjustCasheaOrderDialog({ isOpen, onOpenChange, order }: AdjustCasheaOrderDialogProps) {
  const saleTotalQuery = useCasheaSaleTotal(order.sale_id, isOpen);
  const saleTotalUsd = saleTotalQuery.data ?? null;
  const orderForm = useConfirmableCasheaOrderForm(saleTotalUsd, {
    initialDraft: toCasheaOrderDraft(order),
    resetOnOrderNumberChange: false,
    onSubmit: adjustOrder,
  });
  const adjustMutation = useAdjustCasheaOrder();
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
    await adjustMutation.mutateAsync(adjustment);
    toast.success("Orden Cashea ajustada");
    onOpenChange(false);
  }

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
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
          <CasheaOrderProducts saleId={order.sale_id} isOpen={isOpen} />
        </div>
      </section>

      {isPastSaleDate && (
        <CasheaDialogWarning>
          <p>
            Esta orden corresponde a una venta del <strong>{formatCalendarDateString(order.sale_date)}</strong>. Puedes
            ajustarla para conciliar el Depósito Cashea, pero el Cierre de caja guardado de esa fecha no se recalculará.
          </p>
        </CasheaDialogWarning>
      )}

      <CasheaOrderFormCard showLogo={false} editableCoupon orderForm={orderForm} disabled={adjustMutation.isPending} />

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
