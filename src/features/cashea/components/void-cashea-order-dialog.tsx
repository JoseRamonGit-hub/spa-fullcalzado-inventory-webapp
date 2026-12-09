import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { X } from "lucide-react";
import { toast } from "sonner";
import type { RadioGroupFieldOption } from "@/components/forms/radio-group-field";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { Button } from "@/components/ui/button";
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
const VOID_REASON_FIELD = requiredFieldOptions("Elige el motivo de la anulación");

const reasonOptions = [
  {
    value: "customer_return",
    label: casheaVoidReasonLabels.customer_return,
  },
  { value: "registration_error", label: casheaVoidReasonLabels.registration_error },
] satisfies (RadioGroupFieldOption & { value: CasheaVoidReason })[];

type VoidCasheaOrderDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  order: CasheaOrder;
  onStartReturn: (order: CasheaOrder) => void;
  onVoided?: (orderId: string) => void;
};

export function VoidCasheaOrderDialog({
  isOpen,
  onOpenChange,
  order,
  onStartReturn,
  onVoided,
}: VoidCasheaOrderDialogProps) {
  const voidMutation = useVoidCasheaOrder();
  const [isRescue, setIsRescue] = useState(false);
  const form = useAppForm({
    defaultValues: VOID_FORM_DEFAULTS,
    onSubmit: voidOrder,
  });
  const { reason, note } = useStore(form.store, (state) => state.values);
  const opensAssistant = reason === "customer_return" && !isRescue;
  const orderVoid = reason && !opensAssistant && note.trim() ? { orderId: order.id, reason, note: note.trim() } : null;
  const receivableUsd = getCasheaReceivableUsd(order);

  async function voidOrder() {
    if (!orderVoid) return;
    await voidMutation.mutateAsync(orderVoid);
    toast.success("Orden Cashea anulada");
    onVoided?.(order.id);
    onOpenChange(false);
  }

  function confirm() {
    if (opensAssistant) {
      onOpenChange(false);
      onStartReturn(order);
      return;
    }
    return form.handleSubmit();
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
      description="La opción Devolución del cliente permite revisar los productos y el movimiento en caja."
      media={
        <CasheaBadgedLogo
          badgeIcon={<X strokeWidth={3} aria-hidden="true" />}
          badgeClassName="bg-destructive text-white"
        />
      }
      confirmLabel={
        opensAssistant ? "Abrir asistente de Devolución / Cambio" : isRescue ? "Solo anular orden" : "Anular orden"
      }
      pendingLabel="Anulando..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, VOID_ERROR_MESSAGE)}
      isSubmissionPending={voidMutation.isPending}
      onConfirmSubmit={confirm}
      confirmDisabled={!opensAssistant && !orderVoid}
      variant={opensAssistant ? "default" : "danger"}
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
        <form.AppField
          name="reason"
          {...VOID_REASON_FIELD}
          listeners={{ ...VOID_REASON_FIELD.listeners, onChange: () => setIsRescue(false) }}
        >
          {(field) => (
            <field.RadioGroupField label="Motivo" options={reasonOptions} disabled={voidMutation.isPending} compact />
          )}
        </form.AppField>

        {opensAssistant && (
          <CasheaDialogWarning role="status">
            <p>
              La Inicial registrada fue de{" "}
              <strong className="data-value">{formatCurrencyUSD(order.paid_today_usd)}</strong>. El asistente calcula
              cuánto entregar o cobrar según los productos y la modalidad elegida.
            </p>
            <p>Si ya generaste el Cierre de caja de hoy, actualízalo después de registrar la operación.</p>
          </CasheaDialogWarning>
        )}

        {reason === "customer_return" && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto min-h-9 self-start px-0 text-left whitespace-normal"
            disabled={voidMutation.isPending}
            onClick={() => setIsRescue(!isRescue)}
          >
            {isRescue
              ? "Volver a la opción del asistente"
              : "Ya registré la devolución o cambio aparte: solo anular orden"}
          </Button>
        )}

        {(reason === "registration_error" || isRescue) && (
          <form.AppField name="note" {...requiredFieldOptions("Escribe una nota para la anulación")}>
            {(field) => (
              <field.TextareaField
                label="Nota"
                placeholder={
                  isRescue
                    ? "Indica dónde quedó registrada la devolución o el cambio"
                    : "Explica por qué se anula la orden"
                }
                rows={3}
                disabled={voidMutation.isPending}
                required
                compact
              />
            )}
          </form.AppField>
        )}
      </FieldGroup>
    </ModalConfirmDialog>
  );
}
