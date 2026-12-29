import { useStore } from "@tanstack/react-form";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { useAppForm } from "@/hooks/form";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import { formatCalendarDateString, formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import { requiredFieldOptions } from "@/utils/form-validators";
import { useRevertCasheaDeposit } from "../data/use-cashea-mutations";
import { useCasheaDeposit } from "../data/use-cashea-queries";
import { CasheaDialogError, CasheaDialogSummary } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import { useIdempotentRequestId } from "../shared/use-idempotent-request-id";

const REVERT_ERROR_MESSAGE = "No se pudo revertir el Depósito Cashea. Revisa la conexión e intenta de nuevo.";

type RevertCasheaDepositDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  depositId: string;
};

export function RevertCasheaDepositDialog({ isOpen, onOpenChange, depositId }: RevertCasheaDepositDialogProps) {
  const depositQuery = useCasheaDeposit(depositId, isOpen);
  const deposit = depositQuery.data;
  const revertMutation = useRevertCasheaDeposit();
  const { getRequestId, clearRequestId } = useIdempotentRequestId();
  const form = useAppForm({ defaultValues: { note: "" }, onSubmit: revertDeposit });
  const note = useStore(form.store, (state) => state.values.note.trim());
  const reversal = deposit && note ? { depositId, note } : null;

  async function revertDeposit() {
    if (!reversal) return;
    const requestId = getRequestId([reversal.depositId, reversal.note]);
    await revertMutation.mutateAsync({
      ...reversal,
      requestId,
    });
    clearRequestId();
    toast.success("Depósito Cashea revertido");
    onOpenChange(false);
  }

  const orderNumbers = deposit?.cashea_orders.map((order, index) => (
    <span key={order.order_number}>
      {index > 0 && ", "}
      <CasheaOrderNumber value={order.order_number} />
    </span>
  ));

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Revertir depósito Cashea"
      media={
        <CasheaBadgedLogo
          badgeIcon={<Undo2 strokeWidth={3} aria-hidden="true" />}
          badgeClassName="bg-destructive text-white"
        />
      }
      confirmLabel="Revertir depósito"
      pendingLabel="Revirtiendo..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, REVERT_ERROR_MESSAGE)}
      isSubmissionPending={revertMutation.isPending}
      onConfirmSubmit={() => form.handleSubmit()}
      confirmDisabled={!reversal}
      variant="danger"
    >
      {depositQuery.isError && (
        <CasheaDialogError onRetry={() => void depositQuery.refetch()} isRetrying={depositQuery.isFetching}>
          No pudimos cargar los datos del depósito.
        </CasheaDialogError>
      )}

      <CasheaDialogSummary
        label="Datos del depósito"
        rows={[
          {
            label: "Fecha",
            value: deposit ? (
              <>
                {formatCalendarDateString(deposit.deposit_date)}
                {deposit.reference && <span className="text-muted-foreground"> · {deposit.reference}</span>}
              </>
            ) : (
              "—"
            ),
          },
          { label: "Órdenes", value: orderNumbers?.length ? orderNumbers : "—" },
          ...(deposit?.original_net_usd != null
            ? [{ label: "Neto original", value: formatCurrencyUSD(deposit.original_net_usd) }]
            : []),
          {
            label: deposit?.original_net_usd != null ? "Neto ajustado" : "Neto esperado",
            value: deposit ? formatCurrencyUSD(deposit.expected_net_usd) : "—",
          },
          { label: "Bolívares recibidos", value: deposit ? formatCurrencyVES(deposit.received_ves) : "—", isKey: true },
        ]}
      />

      <form.AppField name="note" {...requiredFieldOptions("Escribe una nota para la reversión")}>
        {(field) => (
          <field.TextareaField
            label="Nota"
            placeholder="Explica qué se registró mal"
            rows={3}
            disabled={revertMutation.isPending}
            compact
          />
        )}
      </form.AppField>
    </ModalConfirmDialog>
  );
}
