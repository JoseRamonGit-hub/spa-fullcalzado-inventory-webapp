import { useRef } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { getBusinessRuleErrorMessage } from "@/lib/errors";
import type { CasheaOrderInput, SaleProductLine } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD, formatDateForBackend } from "@/utils/formatters";
import { useAttachCasheaOrder } from "../data/use-cashea-mutations";
import { useConfirmableCasheaOrderForm } from "./use-cashea-order-form";
import { CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaOrderFormCard } from "./cashea-order-form-card";
import { CasheaOrderProducts } from "../shared/cashea-order-products";

const ATTACH_ERROR_MESSAGE = "No se pudo asociar la Orden Cashea. Revisa la conexión e intenta de nuevo.";
const ATTACH_MISMATCH_DESCRIPTION =
  "Se conservarán ambos importes y la discrepancia quedará pendiente de revisión administrativa sin alterar el Total facturado.";

function getAttachRequestSignature(saleId: string, order: CasheaOrderInput) {
  return JSON.stringify([
    saleId,
    order.order_number,
    order.invoice_number,
    order.total_usd,
    order.paid_today_usd,
    order.financed_usd,
    order.coupon_usd ?? 0,
    order.initial_coupon_usd ?? 0,
  ]);
}

type AttachableCasheaSale = {
  id: string;
  date: string;
  totalUsd: number;
  lines: readonly SaleProductLine[];
};

type AttachCasheaOrderDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  sale: AttachableCasheaSale;
};

export function AttachCasheaOrderDialog({ isOpen, onOpenChange, sale }: AttachCasheaOrderDialogProps) {
  const { id: saleId, date: saleDate, totalUsd: saleTotalUsd, lines: saleLines } = sale;
  const isPastSaleDate = Boolean(saleDate && saleDate < formatDateForBackend(new Date()));

  const orderForm = useConfirmableCasheaOrderForm(saleTotalUsd, {
    onSubmit: attachOrder,
    saleTotalToleranceCents: 0,
  });
  const order = orderForm.confirmedOrder;
  const attachMutation = useAttachCasheaOrder();
  const pendingRequestRef = useRef<{ signature: string; requestId: string } | null>(null);

  async function attachOrder() {
    if (!order) return;
    const signature = getAttachRequestSignature(saleId, order);
    if (pendingRequestRef.current?.signature !== signature) {
      pendingRequestRef.current = { signature, requestId: crypto.randomUUID() };
    }
    const receipt = await attachMutation.mutateAsync({
      requestId: pendingRequestRef.current.requestId,
      saleId,
      order,
    });
    pendingRequestRef.current = null;
    toast.success(
      receipt.has_pending_discrepancy
        ? "Orden Cashea asociada con discrepancia pendiente de revisión"
        : "Orden Cashea asociada a la venta",
    );
    onOpenChange(false);
  }

  return (
    <ModalConfirmDialog
      asForm
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Asociar venta a orden Cashea"
      media={
        <CasheaBadgedLogo
          badgeIcon={<Plus strokeWidth={3} aria-hidden="true" />}
          badgeClassName="bg-success text-success-foreground"
        />
      }
      confirmLabel="Asociar orden"
      pendingLabel="Asociando..."
      submissionErrorMessage={(error) => getBusinessRuleErrorMessage(error, ATTACH_ERROR_MESSAGE)}
      isSubmissionPending={attachMutation.isPending}
      onConfirmSubmit={() => orderForm.form.handleSubmit()}
      confirmDisabled={!order}
    >
      <section aria-label="Datos de la venta" className="bg-card overflow-hidden rounded-md border">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-2 text-sm">
          <div>
            Total de la venta <strong className="data-value ml-1">{formatCurrencyUSD(saleTotalUsd)}</strong>
          </div>
          <span className="text-muted-foreground text-xs">{formatCalendarDateString(saleDate)}</span>
        </div>
        <div className="custom-scrollbar max-h-44 overflow-y-auto">
          <CasheaOrderProducts saleId={saleId} isOpen={isOpen} preloadedLines={saleLines} showLineTotals />
        </div>
      </section>

      {isPastSaleDate && (
        <CasheaDialogWarning>El Cierre de caja guardado de esa fecha no se recalculará.</CasheaDialogWarning>
      )}

      <CasheaOrderFormCard
        orderForm={orderForm}
        disabled={attachMutation.isPending}
        mismatchDescription={ATTACH_MISMATCH_DESCRIPTION}
      />
    </ModalConfirmDialog>
  );
}
