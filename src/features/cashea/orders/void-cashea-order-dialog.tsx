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
import type { CasheaVoidReason } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { PendingIndividualOrder } from "../shared/cashea-order-actions";
import { requiredFieldOptions } from "@/utils/form-validators";
import { casheaVoidReasonLabels } from "../data/cashea-constants";
import { useVoidCasheaOrder } from "../data/use-cashea-mutations";
import { CasheaDialogWarning, CasheaOrderSummary } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import { useIdempotentRequestId } from "../shared/use-idempotent-request-id";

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
  order: PendingIndividualOrder;
  onStartReturn: (order: PendingIndividualOrder) => void;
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
  const { getRequestId, clearRequestId } = useIdempotentRequestId();
  const [isRescue, setIsRescue] = useState(false);
  const form = useAppForm({
    defaultValues: VOID_FORM_DEFAULTS,
    onSubmit: voidOrder,
  });
  const { reason, note } = useStore(form.store, (state) => state.values);
  const opensAssistant = reason === "customer_return" && !isRescue;
  const orderVoid = reason && !opensAssistant && note.trim() ? { orderId: order.id, reason, note: note.trim() } : null;

  async function voidOrder() {
    if (!orderVoid) return;
    const receipt = await voidMutation.mutateAsync({
      ...orderVoid,
      requestId: getRequestId([orderVoid.orderId, orderVoid.reason, orderVoid.note]),
    });
    clearRequestId();
    toast.success(
      receipt.can_reattach
        ? "Orden Cashea anulada por error de registro. Puedes reasociar otra orden desde Ventas."
        : "Orden Cashea anulada",
    );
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
      <CasheaOrderSummary order={order} label="Datos de la orden" />

      <FieldGroup className="gap-3.5">
        <form.AppField
          name="reason"
          {...VOID_REASON_FIELD}
          listeners={{ ...VOID_REASON_FIELD.listeners, onChange: () => setIsRescue(false) }}
        >
          {(field) => (
            <field.RadioGroupField label="Motivo" options={reasonOptions} disabled={voidMutation.isPending} compact />
          )}
        </form.AppField>

        {reason === "registration_error" && (
          <p className="bg-muted/50 text-muted-foreground rounded-md border px-3 py-2 text-xs leading-snug">
            Retira la asociación de Cashea sin registrar una devolución ni modificar la Venta. Luego podrás asociar otra
            Orden Cashea desde Ventas.
          </p>
        )}

        {reason === "customer_return" && (
          <div className="flex flex-col gap-2">
            {opensAssistant && (
              <CasheaDialogWarning role="status">
                <p>
                  La Inicial registrada fue de{" "}
                  <strong className="data-value">{formatCurrencyUSD(order.paid_today_usd)}</strong>. El asistente
                  calcula cuánto entregar o cobrar según los productos y la modalidad elegida.
                </p>
                <p>Si ya generaste el Cierre de caja de hoy, actualízalo después de registrar la operación.</p>
              </CasheaDialogWarning>
            )}

            <Button
              type="button"
              variant="link"
              size="xs"
              className="h-auto self-start px-0 py-0.5 text-left text-xs whitespace-normal"
              disabled={voidMutation.isPending}
              onClick={() => setIsRescue(!isRescue)}
            >
              {isRescue
                ? "Volver a la opción del asistente"
                : "Ya registré la devolución o cambio aparte: solo anular orden"}
            </Button>
          </div>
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
