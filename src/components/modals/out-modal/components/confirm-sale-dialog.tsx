import { useState, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { ModalConfirmDialog } from "@/components/modals/shared/modal-ui";
import { SaleSummaryCard } from "@/components/modals/shared/sale-summary";
import { getSaleSubmissionErrorMessage } from "@/components/modals/shared/submission-messages";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import {
  CasheaCouponBadge,
  CasheaInvoiceNumber,
  CasheaLogoIcon,
  CasheaOrderNumber,
  CasheaTotalMismatchNotice,
  getCasheaReceivableUsd,
} from "@/features/cashea";
import { cn } from "@/lib/utils";
import type { CasheaOrderInput } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import { calculateCasheaVesBreakdown } from "@/utils/money";
import type { PendingSaleLine } from "../types";

type ConfirmSaleDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  pendingSaleLines: PendingSaleLine[];
  exchangeRate: ModalExchangeRate;
  productsTotalUsd?: number;
  productsTotalVes?: number;
  surchargeUsd?: number;
  surchargeVes?: number;
  totalAmountUsd: number;
  totalAmountVes: number;
  casheaOrder?: CasheaOrderInput | null;
  casheaSaleTotalMismatch?: boolean;
  isSubmissionPending: boolean;
  onConfirmSubmit: () => void | Promise<void>;
};

export function ConfirmSaleDialog({
  isOpen,
  onOpenChange,
  pendingSaleLines,
  exchangeRate,
  productsTotalUsd,
  productsTotalVes,
  surchargeUsd = 0,
  surchargeVes = 0,
  totalAmountUsd,
  totalAmountVes,
  casheaOrder = null,
  casheaSaleTotalMismatch = false,
  isSubmissionPending,
  onConfirmSubmit,
}: ConfirmSaleDialogProps) {
  const [isOrderTotalConfirmed, setIsOrderTotalConfirmed] = useState(false);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) setIsOrderTotalConfirmed(false);
  }

  const hasOrderTotalMismatch = casheaOrder !== null && casheaSaleTotalMismatch;
  const isOrderTotalPending = hasOrderTotalMismatch && !isOrderTotalConfirmed;
  const initialCouponUsd = casheaOrder?.initial_coupon_usd ?? 0;
  const casheaReceivableUsd = casheaOrder ? getCasheaReceivableUsd(casheaOrder) : 0;
  const casheaVes =
    casheaOrder && exchangeRate.isReady
      ? calculateCasheaVesBreakdown({
          totalUsd: casheaOrder.total_usd,
          paidTodayUsd: casheaOrder.paid_today_usd,
          receivableUsd: casheaReceivableUsd,
          exchangeRate: exchangeRate.value,
          saleTotalUsd: totalAmountUsd,
        })
      : null;
  const surchargeDetails =
    surchargeUsd > 0
      ? [
          {
            label: "Subtotal productos",
            usd: productsTotalUsd ?? totalAmountUsd,
            ves: exchangeRate.isReady ? (productsTotalVes ?? totalAmountVes) : null,
          },
          {
            label: "Recargo comercial",
            usd: surchargeUsd,
            ves: exchangeRate.isReady ? surchargeVes : null,
          },
        ]
      : undefined;

  return (
    <ModalConfirmDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={casheaOrder ? "Confirmar venta Cashea" : "Confirmar venta"}
      confirmLabel="Registrar venta"
      pendingLabel="Registrando..."
      submissionErrorMessage={getSaleSubmissionErrorMessage}
      isSubmissionPending={isSubmissionPending}
      onConfirmSubmit={onConfirmSubmit}
      confirmDisabled={!exchangeRate.isReady || isOrderTotalPending}
    >
      <SaleSummaryCard
        title="Productos"
        lines={pendingSaleLines.map((saleLine) => ({
          key: saleLine.tempId,
          code: saleLine.code,
          description: saleLine.description,
          quantity: saleLine.quantity,
          priceUsd: saleLine.priceUsd,
          totalUsd: saleLine.totalUsd,
        }))}
        details={surchargeDetails}
        totalUsd={totalAmountUsd}
        totalVes={exchangeRate.isReady ? totalAmountVes : null}
        exchangeRate={exchangeRate.isReady ? exchangeRate.displayValue : null}
        notice={
          !exchangeRate.isReady && (
            <p className="text-warning-foreground dark:text-warning mt-2 flex items-start gap-1.5 text-xs font-medium">
              <TriangleAlert className="text-warning mt-px size-3.5 shrink-0" aria-hidden="true" />
              {exchangeRate.statusMessage}
            </p>
          )
        }
      />

      {casheaOrder && (
        <section aria-labelledby="confirm-sale-cashea" className="bg-card overflow-hidden rounded-md border">
          <header className="bg-muted/70 flex items-center gap-2 border-b px-3 py-2">
            <CasheaLogoIcon className="size-5 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 [overflow-wrap:anywhere]">
              <h3 id="confirm-sale-cashea" className="text-sm font-normal">
                Pago con Cashea
              </h3>
              <p className="text-muted-foreground text-xs">
                Orden <CasheaOrderNumber value={casheaOrder.order_number} /> ·{" "}
                <span className="data-value text-foreground font-normal">
                  <CasheaInvoiceNumber value={casheaOrder.invoice_number} withLabel />
                </span>
              </p>
            </div>
          </header>

          <dl>
            <CasheaAmountRow
              emphasized
              label="Inicial"
              value={formatCurrencyUSD(casheaOrder.paid_today_usd)}
              secondaryValue={casheaVes ? formatCurrencyVES(casheaVes.paidTodayVes) : null}
            />
            <CasheaAmountRow
              label="Monto financiado"
              value={formatCurrencyUSD(casheaOrder.financed_usd)}
              secondaryValue={initialCouponUsd === 0 && casheaVes ? formatCurrencyVES(casheaVes.receivableVes) : null}
            />
            {initialCouponUsd > 0 && (
              <>
                <CasheaAmountRow label="Cupón de cuota inicial" value={formatCurrencyUSD(initialCouponUsd)} />
                <CasheaAmountRow
                  label="Cuenta por cobrar Cashea"
                  value={formatCurrencyUSD(casheaReceivableUsd)}
                  secondaryValue={casheaVes ? formatCurrencyVES(casheaVes.receivableVes) : null}
                />
              </>
            )}
            <CasheaAmountRow
              label="Total de la orden"
              badge={
                casheaOrder.coupon_usd != null && casheaOrder.coupon_usd > 0 ? (
                  <CasheaCouponBadge amount={casheaOrder.coupon_usd} />
                ) : null
              }
              value={formatCurrencyUSD(casheaOrder.total_usd)}
              secondaryValue={casheaVes?.isSquared ? formatCurrencyVES(totalAmountVes) : null}
              className={cn(hasOrderTotalMismatch && "[&_dd]:text-warning-foreground dark:[&_dd]:text-warning")}
            />
          </dl>

          {hasOrderTotalMismatch && (
            <CasheaTotalMismatchNotice
              orderTotalUsd={casheaOrder.total_usd}
              saleTotalUsd={totalAmountUsd}
              confirmed={isOrderTotalConfirmed}
              onConfirmedChange={setIsOrderTotalConfirmed}
              disabled={isSubmissionPending}
              className="border-warning/40 rounded-none border-t"
            />
          )}
        </section>
      )}
    </ModalConfirmDialog>
  );
}

type CasheaAmountRowProps = {
  label: string;
  badge?: ReactNode;
  value: string;
  secondaryValue?: string | null;
  emphasized?: boolean;
  className?: string;
};

function CasheaAmountRow({
  label,
  badge,
  value,
  secondaryValue = null,
  emphasized = false,
  className,
}: CasheaAmountRowProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-t px-3 py-1.5 text-xs leading-5 first:border-t-0",
        emphasized ? "border-border" : "border-border/60",
        className,
      )}
    >
      <dt
        className={cn(
          "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5",
          emphasized ? "text-foreground font-semibold" : "text-muted-foreground font-normal",
        )}
      >
        <span>{label}</span>
        {badge}
      </dt>
      <dd
        className={cn(
          "data-value text-foreground flex shrink-0 items-baseline justify-end gap-2 whitespace-nowrap",
          emphasized ? "font-semibold" : "font-normal",
        )}
      >
        <span>{value}</span>
        {secondaryValue && <span className="text-muted-foreground font-normal">{secondaryValue}</span>}
      </dd>
    </div>
  );
}
