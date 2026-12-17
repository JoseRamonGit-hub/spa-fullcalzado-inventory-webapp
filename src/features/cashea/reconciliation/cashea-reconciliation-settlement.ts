import type { CasheaOrder } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { fromCents, toCents } from "@/utils/money";
import { getCasheaServicesTotalUsd, sumCasheaOrders } from "../data/cashea-receivables";
import { adjustmentLabels, type ReportAdjustment } from "./cashea-report-adjustments";
import type { ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";
import type {
  FinancialComparisonMetricKey,
  FinancialComparisonRow,
  ReconciledBusinessGroup,
  ReconciledReportOrderRow,
} from "./reconcile-cashea-weekly-report";

export const ORDER_AMOUNT_MATCH_TOLERANCE_CENTS = 1;
export const ORDER_AMOUNT_MINOR_DIFFERENCE_MAX_CENTS = 5;
export const CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS = 2;

export type ReceivedVesProrationShare = {
  businessId: string;
  expectedNetUsd: number;
  financedUsd: number;
};

export type ReceivedVesBusinessAllocation = {
  businessId: string;
  receivedVes: number;
};

export function prorateReceivedVesAcrossBusinesses(
  totalReceivedVes: number,
  shares: readonly ReceivedVesProrationShare[],
): ReceivedVesBusinessAllocation[] {
  const nets = shares.map((share) => toCents(share.expectedNetUsd));
  const weights = nets.every((weight) => weight > 0)
    ? nets
    : shares.map((share) => Math.max(1, toCents(share.financedUsd)));
  return prorateCents(toCents(totalReceivedVes), weights, true).map((cents, index) => ({
    businessId: shares[index].businessId,
    receivedVes: fromCents(cents),
  }));
}

function prorateCents(totalCents: number, weights: readonly number[], ensurePositiveShares: boolean) {
  if (weights.length === 0) return [];
  if (weights.length === 1) return [totalCents];
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!totalWeight) return weights.map(() => 0);

  const exactShares = weights.map((weight, index) => {
    const exactCents = (totalCents * weight) / totalWeight;
    const flooredCents = Math.floor(exactCents);
    return {
      index,
      weight,
      cents: flooredCents,
      remainder: exactCents - flooredCents,
    };
  });

  const remainingCents = totalCents - exactShares.reduce((sum, entry) => sum + entry.cents, 0);
  const sortedByRemainder = [...exactShares].sort((left, right) => {
    if (right.remainder !== left.remainder) return right.remainder - left.remainder;
    if (right.weight !== left.weight) return right.weight - left.weight;
    return left.index - right.index;
  });

  for (let idx = 0; idx < remainingCents; idx++) {
    sortedByRemainder[idx % sortedByRemainder.length].cents += 1;
  }

  if (ensurePositiveShares && totalCents >= exactShares.length) {
    for (const entry of exactShares) {
      if (entry.cents > 0) continue;
      const donor = exactShares
        .filter((candidate) => candidate.cents > 1)
        .sort((left, right) => right.cents - left.cents)[0];
      if (!donor) break;
      donor.cents -= 1;
      entry.cents += 1;
    }
  }

  return exactShares.map((entry) => entry.cents);
}

export function distributeAdjustments(groups: ReconciledBusinessGroup[], adjustments: ReportAdjustment[]) {
  for (const { key, amountUsd } of adjustments) {
    const weights = groups.map(({ totals }) =>
      Math.max(0, toCents(key === "iva_withheld" ? totals.ivaUsd : totals.expectedNetUsd)),
    );
    const allocations = prorateCents(toCents(Math.abs(amountUsd)), weights, false);
    allocations.forEach((cents, index) => {
      if (!cents) return;
      const group = groups[index];
      const portion = Math.sign(amountUsd) * cents;
      group.adjustments.push({ key, amountUsd: fromCents(portion) });
      group.depositNetUsd = fromCents(toCents(group.depositNetUsd) + portion);
    });
  }
}

// A single business can revert its deposit independently. Subtract only complete,
// matching deposits from the same report origin, once per deposit, never per order.
export function remainingReportAdjustments(
  rows: ReconciledReportOrderRow[],
  activeBusinessId: string,
  adjustments: ReportAdjustment[],
) {
  const collected = new Map<string, CasheaOrder[]>();
  const pendingBusinesses = new Set<string>();
  for (const row of rows) {
    const order = row.appOrder;
    if (!order || row.hasDateDifference || row.totalDifferenceUsd || row.financedDifferenceUsd) return null;
    if (row.isCollectible) {
      pendingBusinesses.add(order.business_id);
      continue;
    }
    if (row.status !== "already_collected" || !order.deposit_id) return null;
    const group = collected.get(order.deposit_id) ?? [];
    group.push(order);
    collected.set(order.deposit_id, group);
  }
  if (!pendingBusinesses.size || !collected.size) return null;
  const remaining = adjustments.map((item) => ({ ...item }));
  let paidCents = 0;
  for (const orders of collected.values()) {
    const { deposit, business_id } = orders[0];
    const parts = deposit?.report_adjustments;
    if (
      !deposit ||
      pendingBusinesses.has(business_id) ||
      (deposit.report_business_id ?? business_id) !== activeBusinessId ||
      deposit.orders?.[0]?.count !== orders.length ||
      deposit.original_net_usd !== sumCasheaOrders(orders).expectedNetUsd ||
      deposit.expected_net_usd == null ||
      !parts ||
      typeof parts !== "object" ||
      Array.isArray(parts)
    )
      return null;
    for (const [key, amount] of Object.entries(parts)) {
      const item = remaining.find((candidate) => candidate.key === key);
      if (
        !item ||
        typeof amount !== "number" ||
        Math.sign(item.amountUsd) !== Math.sign(amount) ||
        Math.abs(amount) > Math.abs(item.amountUsd)
      )
        return null;
      item.amountUsd = fromCents(toCents(item.amountUsd) - toCents(amount));
    }
    paidCents += toCents(deposit.expected_net_usd);
  }
  return { remaining: remaining.filter((item) => item.amountUsd !== 0), paidUsd: fromCents(paidCents) };
}

function buildComparisonRow(
  key: FinancialComparisonMetricKey,
  label: string,
  reportUsd: number,
  appUsd: number,
  toleranceCents: number,
  isKey?: boolean,
): FinancialComparisonRow {
  const differenceCents = toCents(appUsd) - toCents(reportUsd);
  return {
    key,
    label,
    reportUsd,
    appUsd,
    differenceUsd: fromCents(differenceCents),
    isWithinTolerance: Math.abs(differenceCents) <= toleranceCents,
    isKey,
  };
}

export function buildFinancialComparisonRows({
  report,
  consolidatedAppTotals,
  appliedAdjustments,
  depositExpectedNetCents,
  previouslyCollectedUsd,
  hasPreviousPartialDeposits,
}: {
  report: ParsedCasheaWeeklyReport;
  consolidatedAppTotals: ReturnType<typeof sumCasheaOrders>;
  appliedAdjustments: ReportAdjustment[];
  depositExpectedNetCents: number;
  previouslyCollectedUsd: number;
  hasPreviousPartialDeposits: boolean;
}): FinancialComparisonRow[] {
  const appServicesTotalUsd = getCasheaServicesTotalUsd({
    service_fee_usd: consolidatedAppTotals.serviceFeeUsd,
    iva_usd: fromCents(
      toCents(consolidatedAppTotals.ivaUsd) -
        toCents(appliedAdjustments.find((item) => item.key === "iva_withheld")?.amountUsd ?? 0),
    ),
    islr_usd: consolidatedAppTotals.islrUsd,
  });

  const rows: FinancialComparisonRow[] = [
    buildComparisonRow(
      "totalSalesUsd",
      "Ventas totales",
      report.summary.totalSalesUsd,
      consolidatedAppTotals.totalUsd,
      1,
    ),
    buildComparisonRow(
      "paidInStoreUsd",
      "Inicial",
      report.summary.paidInStoreUsd,
      consolidatedAppTotals.paidTodayUsd,
      1,
    ),
    buildComparisonRow(
      "financedUsd",
      "Monto financiado",
      report.summary.financedUsd,
      consolidatedAppTotals.financedUsd,
      1,
    ),
  ];

  if (report.summary.initialCouponPaymentUsd > 0 || consolidatedAppTotals.initialCouponUsd > 0) {
    rows.push(
      buildComparisonRow(
        "initialCouponUsd",
        "Cupón de cuota inicial",
        report.summary.initialCouponPaymentUsd,
        consolidatedAppTotals.initialCouponUsd,
        1,
      ),
    );
  }

  rows.push(
    buildComparisonRow(
      "technologicalServicesUsd",
      "Servicios tecnológicos",
      report.summary.totalTechnologicalServicesUsd,
      appServicesTotalUsd,
      CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS,
    ),
    buildComparisonRow(
      "advanceDiscountUsd",
      "Descuento sobre el monto financiado",
      report.summary.advanceDiscountUsd,
      consolidatedAppTotals.advanceDiscountUsd,
      CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS,
    ),
    buildComparisonRow(
      "expectedNetUsd",
      hasPreviousPartialDeposits
        ? "Neto con depósitos anteriores"
        : appliedAdjustments.length
          ? "Neto ajustado"
          : "Neto esperado",
      report.summary.totalPayableUsd,
      fromCents(depositExpectedNetCents + toCents(previouslyCollectedUsd)),
      CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS,
      true,
    ),
  );

  return rows;
}

export function evaluateReconciliationReadiness({
  report,
  collectibleOrdersCount,
  businessGroups,
  availableAdjustments,
  appliedAdjustments,
  minorAmountDifferenceCount,
  majorAmountDifferenceCount,
  alreadyCollectedCount,
  voidedInAppCount,
  missingInAppCount,
  duplicateOrderNumberCount,
  netDifferenceCents,
  netDifferenceUsd,
  hasNetDiscrepancy,
}: {
  report: ParsedCasheaWeeklyReport;
  collectibleOrdersCount: number;
  businessGroups: ReconciledBusinessGroup[];
  availableAdjustments: ReportAdjustment[];
  appliedAdjustments: ReportAdjustment[];
  minorAmountDifferenceCount: number;
  majorAmountDifferenceCount: number;
  alreadyCollectedCount: number;
  voidedInAppCount: number;
  missingInAppCount: number;
  duplicateOrderNumberCount: number;
  netDifferenceCents: number;
  netDifferenceUsd: number;
  hasNetDiscrepancy: boolean;
}) {
  const blockingReasons: string[] = [];
  if (duplicateOrderNumberCount > 0) {
    blockingReasons.push("Revisa los números de orden duplicados antes de cobrar.");
  } else if (collectibleOrdersCount === 0) {
    blockingReasons.push(
      report.orders.length > 0 && alreadyCollectedCount === report.orders.length
        ? "Todas las órdenes del reporte ya están cobradas."
        : "No hay órdenes de este reporte pendientes de cobro.",
    );
  }

  if (
    appliedAdjustments.length &&
    businessGroups.length > 1 &&
    businessGroups.some((group) => group.totals.expectedNetUsd <= 0)
  ) {
    blockingReasons.push("El prorrateo requiere netos originales positivos.");
  }
  if (
    appliedAdjustments.some(
      (item) =>
        item.key === "iva_withheld" &&
        (item.amountUsd < 0 ||
          toCents(item.amountUsd) > businessGroups.reduce((sum, group) => sum + toCents(group.totals.ivaUsd), 0)),
    )
  ) {
    blockingReasons.push("La retención debe estar entre cero y el IVA de las órdenes.");
  }
  if (appliedAdjustments.length && businessGroups.some((group) => group.depositNetUsd <= 0)) {
    blockingReasons.push("El neto ajustado de cada negocio debe ser positivo.");
  }

  const confirmationReasons: string[] = [];
  if (majorAmountDifferenceCount > 0) {
    confirmationReasons.push(
      majorAmountDifferenceCount === 1
        ? "1 orden con diferencia mayor."
        : `${formatInteger(majorAmountDifferenceCount)} órdenes con diferencias mayores.`,
    );
  }
  if (missingInAppCount > 0) {
    confirmationReasons.push(
      missingInAppCount === 1
        ? "Se excluye 1 orden faltante."
        : `Se excluyen ${formatInteger(missingInAppCount)} órdenes faltantes.`,
    );
  }
  if (voidedInAppCount > 0) {
    confirmationReasons.push(
      voidedInAppCount === 1
        ? "Se excluye 1 orden anulada."
        : `Se excluyen ${formatInteger(voidedInAppCount)} órdenes anuladas.`,
    );
  }
  if (alreadyCollectedCount > 0) {
    confirmationReasons.push(
      alreadyCollectedCount === 1
        ? "Se excluye 1 orden ya cobrada."
        : `Se excluyen ${formatInteger(alreadyCollectedCount)} órdenes ya cobradas.`,
    );
  }
  if (
    report.alerts.hasPriorPeriodAdjustments &&
    !availableAdjustments.some((item) => item.key === "prior_cancellations" || item.key === "service_refund")
  ) {
    confirmationReasons.push("Ajustes de períodos anteriores.");
  }
  for (const item of availableAdjustments) {
    if (!appliedAdjustments.includes(item)) confirmationReasons.push(`${adjustmentLabels[item.key]} sin aplicar.`);
  }
  const isMinorNetDifference =
    minorAmountDifferenceCount > 0 && Math.abs(netDifferenceCents) <= ORDER_AMOUNT_MINOR_DIFFERENCE_MAX_CENTS;
  if (hasNetDiscrepancy && !isMinorNetDifference && (appliedAdjustments.length || confirmationReasons.length === 0)) {
    confirmationReasons.push(
      `El ${appliedAdjustments.length ? "Neto ajustado" : "Neto esperado"} difiere del reporte en ${formatCurrencyUSD(Math.abs(netDifferenceUsd))}.`,
    );
  }

  return { blockingReasons, confirmationReasons };
}
