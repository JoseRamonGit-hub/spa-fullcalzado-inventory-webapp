import { Check, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import type { CasheaDepositInput, CasheaOrder } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { CASHEA_DEPOSIT_REGISTER_ERROR_MESSAGE } from "./cashea-deposit-draft";
import { useCasheaDepositForm } from "./use-cashea-deposit-form";
import { useRegisterCasheaDeposit } from "../data/use-cashea-mutations";
import { CasheaDepositFormFields, CasheaDepositPreviewSummary } from "./cashea-deposit-preview";
import { CasheaDialogSummary, CasheaOrderInvoice } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaOrderAmountList } from "../shared/cashea-order-amount-list";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import { useIdempotentRequestId } from "../shared/use-idempotent-request-id";

type RegisterCasheaDepositDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  orders: CasheaOrder[];
  onRegistered?: (orderIds: string[]) => void;
};

export function RegisterCasheaDepositDialog({
  isOpen,
  onOpenChange,
  orders,
  onRegistered,
}: RegisterCasheaDepositDialogProps) {
  const registerMutation = useRegisterCasheaDeposit();
  const [singleOrder] = orders.length === 1 ? orders : [];
  const { getRequestId, clearRequestId } = useIdempotentRequestId();

  const depositForm = useCasheaDepositForm({
    orders,
    onSubmit: registerDeposit,
  });

  async function registerDeposit(deposit: CasheaDepositInput) {
    const expectedOriginalNetUsd = depositForm.preview.expectedNetUsd;
    const requestId = getRequestId([
      [...deposit.orderIds].sort(),
      deposit.receivedVes,
      deposit.depositDate,
      deposit.appliedRate,
      deposit.reference,
      expectedOriginalNetUsd,
    ]);
    await registerMutation.mutateAsync({
      ...deposit,
      requestId,
      expectedOriginalNetUsd,
    });
    clearRequestId();
    toast.success(singleOrder ? "Orden Cashea cobrada" : `${formatInteger(orders.length)} órdenes Cashea cobradas`);
    onRegistered?.(deposit.orderIds);
    onOpenChange(false);
  }

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={
        singleOrder ? (
          <>
            Cobrar orden Cashea <CasheaOrderNumber value={singleOrder.order_number} />
          </>
        ) : (
          "Registrar depósito Cashea"
        )
      }
      media={
        <CasheaBadgedLogo
          badgeIcon={<Check strokeWidth={3} aria-hidden="true" />}
          badgeClassName="bg-success text-success-foreground"
        />
      }
      confirmLabel="Registrar depósito"
      pendingLabel="Registrando..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, CASHEA_DEPOSIT_REGISTER_ERROR_MESSAGE)}
      isSubmissionPending={registerMutation.isPending}
      onConfirmSubmit={() => depositForm.form.handleSubmit()}
      confirmDisabled={!depositForm.deposit}
    >
      {singleOrder ? (
        <CasheaDialogSummary
          label="Orden del depósito"
          rows={[
            { label: "Factura", value: <CasheaOrderInvoice order={singleOrder} /> },
            { label: "Neto esperado", value: formatCurrencyUSD(depositForm.preview.expectedNetUsd), isKey: true },
          ]}
        />
      ) : (
        <section aria-label="Órdenes del depósito" className="bg-card overflow-hidden rounded-md border text-sm">
          <div className="bg-muted/60 text-muted-foreground flex justify-between gap-3 border-b px-3 py-2 text-xs">
            <h3>Órdenes ({formatInteger(orders.length)})</h3>
            <span>Neto esperado</span>
          </div>
          <div className="custom-scrollbar max-h-[min(34dvh,16rem)] divide-y overflow-y-auto">
            {orders.map((order) => (
              <details key={order.id} name="cashea-deposit-breakdown" className="group open:bg-muted/35">
                <summary className="hover:bg-muted/40 focus-visible:outline-ring flex min-h-9 cursor-pointer list-none items-center gap-2 px-3 py-1.5 focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0 group-open:rotate-90"
                  />
                  <span className="min-w-0 flex-1 break-all">
                    <CasheaOrderNumber value={order.order_number} />
                  </span>
                  <span className="data-value">{formatCurrencyUSD(order.expected_net_usd)}</span>
                </summary>
                <div className="pr-3 pb-2 pl-9 text-xs">
                  <p className="text-muted-foreground mb-1 break-words">
                    <CasheaOrderInvoice order={order} withLabel />
                  </p>
                  <CasheaOrderAmountList order={order} variant="compact" />
                </div>
              </details>
            ))}
          </div>
          <div className="bg-muted/45 border-foreground/25 flex justify-between gap-3 border-t px-3 py-2 font-semibold">
            <span>Neto esperado del depósito</span>
            <span className="data-value">{formatCurrencyUSD(depositForm.preview.expectedNetUsd)}</span>
          </div>
        </section>
      )}

      <CasheaDepositFormFields depositForm={depositForm} disabled={registerMutation.isPending} />

      <CasheaDepositPreviewSummary preview={depositForm.preview} />
    </ModalConfirmDialog>
  );
}
