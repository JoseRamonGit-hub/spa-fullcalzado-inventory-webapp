import { useStore } from "@tanstack/react-form";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { RadioGroupFieldOption } from "@/components/forms/radio-group-field";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { FieldGroup } from "@/components/ui/field";
import { useAppForm } from "@/hooks/form";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import type { CasheaOrder, CasheaVoidReason } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { requiredFieldOptions } from "@/utils/form-validators";
import { casheaVoidReasonLabels } from "../cashea-constants";
import { getCasheaReceivableUsd } from "../cashea-receivables";
import { useVoidCasheaOrder } from "../hooks/useCasheaMutations";
import { CasheaDialogSummary, CasheaDialogWarning, CasheaOrderInvoice } from "./cashea-dialog-summary";
import { CasheaBadgedLogo } from "./cashea-logo-icon";
import { CasheaOrderNumber } from "./cashea-order-primitives";

const VOID_ERROR_MESSAGE = "No se pudo anular la Orden Cashea. Revisa la conexión e intenta de nuevo.";

const VOID_FORM_DEFAULTS: { reason: CasheaVoidReason | ""; note: string } = { reason: "", note: "" };

const reasonOptions = [
  {
    value: "customer_return",
    label: casheaVoidReasonLabels.customer_return,
    hint: "Registra la devolución en Devoluciones.",
  },
  { value: "registration_error", label: casheaVoidReasonLabels.registration_error },
] satisfies (RadioGroupFieldOption & { value: CasheaVoidReason })[];

type VoidCasheaOrderDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: CasheaOrder;
  onVoided?: (orderId: string) => void;
};

export function VoidCasheaOrderDialog({ isOpen, onOpenChange, order, onVoided }: VoidCasheaOrderDialogProps) {
  const voidMutation = useVoidCasheaOrder();
  const form = useAppForm({
    defaultValues: VOID_FORM_DEFAULTS,
    onSubmit: voidOrder,
  });
  const { reason, note } = useStore(form.store, (state) => state.values);
  const orderVoid = reason && note.trim() ? { orderId: order.id, reason, note: note.trim() } : null;
  const receivableUsd = getCasheaReceivableUsd(order);

  async function voidOrder() {
    if (!orderVoid) return;
    await voidMutation.mutateAsync(orderVoid);
    toast.success("Orden Cashea anulada");
    onVoided?.(order.id);
    onOpenChange(false);
  }

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={
        <>
          Anular orden Cashea <CasheaOrderNumber value={order.order_number} />
        </>
      }
      media={
        <CasheaBadgedLogo
          badgeIcon={<X strokeWidth={3} aria-hidden="true" />}
          badgeClassName="bg-destructive text-white"
        />
      }
      confirmLabel="Anular orden"
      pendingLabel="Anulando..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, VOID_ERROR_MESSAGE)}
      isSubmissionPending={voidMutation.isPending}
      onConfirmSubmit={() => form.handleSubmit()}
      confirmDisabled={!orderVoid}
      variant="danger"
    >
      <CasheaDialogSummary
        label="Datos de la orden"
        rows={[
          { label: "Factura", value: <CasheaOrderInvoice order={order} /> },
          { label: "Total de la orden", value: formatCurrencyUSD(order.total_usd) },
          { label: "Inicial", value: formatCurrencyUSD(order.paid_today_usd) },
          { label: "Monto financiado", value: formatCurrencyUSD(order.financed_usd) },
          ...(order.initial_coupon_usd > 0
            ? [{ label: "Cupón de cuota inicial", value: formatCurrencyUSD(order.initial_coupon_usd) }]
            : []),
          { label: "Por cobrar Cashea", value: formatCurrencyUSD(receivableUsd), isKey: true },
        ]}
      />

      <FieldGroup className="gap-4">
        <form.AppField name="reason" {...requiredFieldOptions("Elige el motivo de la anulación")}>
          {(field) => (
            <field.RadioGroupField label="Motivo" options={reasonOptions} disabled={voidMutation.isPending} compact />
          )}
        </form.AppField>

        {reason === "customer_return" && (
          <CasheaDialogWarning role="status">
            <p>
              Reembolsa en caja solo la Inicial (
              <strong className="data-value">{formatCurrencyUSD(order.paid_today_usd)}</strong>), no el total de la
              orden (<strong className="data-value">{formatCurrencyUSD(order.total_usd)}</strong>).
            </p>
            <p>
              Registra la devolución en Devoluciones y, si ya generaste el Cierre de caja de hoy, actualízalo para
              reflejar esta anulación.
            </p>
          </CasheaDialogWarning>
        )}

        <form.AppField name="note" {...requiredFieldOptions("Escribe una nota para la anulación")}>
          {(field) => (
            <field.TextareaField
              label="Nota"
              placeholder="Explica por qué se anula la orden"
              rows={3}
              disabled={voidMutation.isPending}
              compact
            />
          )}
        </form.AppField>
      </FieldGroup>
    </ModalConfirmDialog>
  );
}
