import type { CasheaAdjustmentKey, CasheaAdjustments } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { CasheaWeeklyReportSummary } from "./parse-cashea-weekly-report";

export const adjustmentLabels: Record<CasheaAdjustmentKey, string> = {
  iva_withheld: "Retención de IVA",
  prior_cancellations: "Cancelaciones y reintegros de períodos anteriores",
  bank_errors: "Errores bancarios",
  coupon_reversal: "Reverso de cupón de cuota inicial",
};

export type ReportAdjustment = { key: CasheaAdjustmentKey; amountUsd: number };

export function reportAdjustments(summary: CasheaWeeklyReportSummary): ReportAdjustment[] {
  // Cashea already nets the discount and service refunds into the cancellation total.
  const items: ReportAdjustment[] = [
    { key: "iva_withheld", amountUsd: summary.ivaWithheldUsd },
    { key: "prior_cancellations", amountUsd: -summary.priorPeriodTotalAdjustmentsUsd },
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
