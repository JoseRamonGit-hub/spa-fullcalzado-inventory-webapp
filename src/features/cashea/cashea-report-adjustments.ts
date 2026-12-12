import type { CasheaAdjustmentKey, CasheaAdjustments } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { toCents } from "@/utils/money";
import type { CasheaWeeklyReportSummary } from "./parse-cashea-weekly-report";

export const adjustmentLabels: Record<CasheaAdjustmentKey, string> = {
  iva_withheld: "Retención de IVA",
  prior_cancellations: "Cancelaciones de períodos anteriores",
  service_refund: "Reintegro de servicios",
  bank_errors: "Errores bancarios",
  coupon_reversal: "Reverso de cupón de cuota inicial",
};

export type ReportAdjustment = { key: CasheaAdjustmentKey; amountUsd: number };

export function reportAdjustments(summary: CasheaWeeklyReportSummary): ReportAdjustment[] {
  // Only split the net line when its components reconcile. Never count both.
  const subtotal = summary.priorPeriodCancellationSubtotalUsd;
  const refund = summary.priorPeriodCanceledServicesRefundUsd;
  const net = summary.priorPeriodTotalAdjustmentsUsd;
  const split = refund > 0 && toCents(subtotal) - toCents(refund) === toCents(net);
  const items: ReportAdjustment[] = [
    { key: "iva_withheld", amountUsd: summary.ivaWithheldUsd },
    { key: "prior_cancellations", amountUsd: split ? -subtotal : -net },
    { key: "service_refund", amountUsd: split ? refund : 0 },
    { key: "bank_errors", amountUsd: -summary.bankErrorsAdjustmentUsd },
    { key: "coupon_reversal", amountUsd: -summary.initialCouponReversalUsd },
  ];
  return items.filter((item) => item.amountUsd !== 0);
}

export function adjustmentAmounts(items: readonly ReportAdjustment[]): CasheaAdjustments {
  return Object.fromEntries(items.map(({ key, amountUsd }) => [key, amountUsd]));
}

export function signedAdjustment(amount: number) {
  return (amount > 0 ? "+" : "") + formatCurrencyUSD(amount);
}
