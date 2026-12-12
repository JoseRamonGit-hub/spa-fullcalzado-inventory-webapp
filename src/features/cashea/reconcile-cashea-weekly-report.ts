import type { Business, CasheaOrder, CasheaAdjustmentKey } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { fromCents, toCents } from "@/utils/money";
import { adjustmentLabels, reportAdjustments, type ReportAdjustment } from "./cashea-report-adjustments";
import { getCasheaServicesTotalUsd, sumCasheaOrders } from "./cashea-receivables";
import type { CasheaWeeklyReportOrder, ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";

export const ORDER_AMOUNT_MATCH_TOLERANCE_CENTS = 1;
export const ORDER_AMOUNT_MINOR_DIFFERENCE_MAX_CENTS = 5;
export const CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS = 2;

export type ReconciledCasheaOrderStatus =
  | "matched"
  | "minor_amount_difference"
  | "major_amount_difference"
  | "already_collected"
  | "voided_in_app"
  | "missing_in_app"
  | "duplicate_order_number";

export type ReconciledReportOrderRow = {
  reportOrder: CasheaWeeklyReportOrder;
  status: ReconciledCasheaOrderStatus;
  appOrder: CasheaOrder | null;
  business: Business | null;
  duplicateBusinesses: Business[];
  totalDifferenceUsd: number | null;
  financedDifferenceUsd: number | null;
  hasDateDifference: boolean;
  isCollectible: boolean;
};

export type PendingAppOrderMissingFromReport = {
  appOrder: CasheaOrder;
  business: Business;
  wasCanceledInSamePeriodReport: boolean;
};

export type ReconciledBusinessGroup = {
  adjustments: ReportAdjustment[];
  depositNetUsd: number;
  business: Business;
  orders: CasheaOrder[];
  totals: ReturnType<typeof sumCasheaOrders>;
};

export type FinancialComparisonMetricKey =
  | "totalSalesUsd"
  | "paidInStoreUsd"
  | "financedUsd"
  | "initialCouponUsd"
  | "technologicalServicesUsd"
  | "advanceDiscountUsd"
  | "expectedNetUsd";

export type FinancialComparisonRow = {
  key: FinancialComparisonMetricKey;
  label: string;
  reportUsd: number;
  appUsd: number;
  differenceUsd: number;
  isWithinTolerance: boolean;
  isKey?: boolean;
};

export type CasheaReconciliationResult = {
  reportOrderRows: ReconciledReportOrderRow[];
  pendingOrdersMissingFromReport: PendingAppOrderMissingFromReport[];
  collectibleOrders: CasheaOrder[];
  businessGroups: ReconciledBusinessGroup[];
  consolidatedAppTotals: ReturnType<typeof sumCasheaOrders>;
  originalNetUsd: number;
  previouslyCollectedUsd: number;
  availableAdjustments: ReportAdjustment[];
  appliedAdjustments: ReportAdjustment[];
  depositExpectedNetUsd: number;
  financialComparisonRows: FinancialComparisonRow[];
  hasAnyFinancialComparisonDiscrepancy: boolean;
  netDifferenceUsd: number;
  hasNetDiscrepancy: boolean;
  counts: {
    totalInReport: number;
    collectible: number;
    matched: number;
    minorAmountDifference: number;
    majorAmountDifference: number;
    dateDifference: number;
    alreadyCollected: number;
    voidedInApp: number;
    missingInApp: number;
    duplicateOrderNumber: number;
    pendingMissingFromReport: number;
  };
  blockingReasons: string[];
  confirmationReasons: string[];
  canRegisterDeposit: boolean;
  requiresExplicitConfirmation: boolean;
  isMultiBusiness: boolean;
};

export type ReceivedVesProrationShare = {
  businessId: string;
  expectedNetUsd: number;
  financedUsd: number;
};

export type ReceivedVesBusinessAllocation = {
  businessId: string;
  receivedVes: number;
};

type ReconcileCasheaWeeklyReportInput = {
  selectedAdjustments?: readonly CasheaAdjustmentKey[];
  report: ParsedCasheaWeeklyReport;
  ordersByBusiness: ReadonlyMap<string, readonly CasheaOrder[]>;
  activeBusinessId: string;
  businessesById: ReadonlyMap<string, Business>;
};

function normalizeOrderNumber(orderNumber: string): string {
  return orderNumber.trim().replace(/^#+/, "");
}

export function hasOrderAmountDifference(differenceUsd: number | null) {
  return differenceUsd !== null && Math.abs(toCents(differenceUsd)) > ORDER_AMOUNT_MATCH_TOLERANCE_CENTS;
}

export function isReconciledOrderNeedingAttention(row: ReconciledReportOrderRow): boolean {
  return row.status !== "matched" || row.hasDateDifference;
}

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

function distributeAdjustments(groups: ReconciledBusinessGroup[], adjustments: ReportAdjustment[]) {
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
function remainingReportAdjustments(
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
      const item = remaining.find((item) => item.key === key);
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

export function reconcileCasheaWeeklyReport({
  selectedAdjustments = [],
  report,
  ordersByBusiness,
  activeBusinessId,
  businessesById,
}: ReconcileCasheaWeeklyReportInput): CasheaReconciliationResult {
  const reportOrderNumbers = new Set(report.orders.map((order) => normalizeOrderNumber(order.orderNumber)));
  const samePeriodCanceledNumbers = new Set(
    report.samePeriodCanceledOrders.map((order) => normalizeOrderNumber(order.orderNumber)),
  );

  const indexedByOrderNumber = new Map<string, Map<string, CasheaOrder[]>>();

  for (const [businessId, orders] of ordersByBusiness.entries()) {
    for (const order of orders) {
      const normalizedNumber = normalizeOrderNumber(order.order_number);
      let businessMap = indexedByOrderNumber.get(normalizedNumber);
      if (!businessMap) {
        businessMap = new Map<string, CasheaOrder[]>();
        indexedByOrderNumber.set(normalizedNumber, businessMap);
      }
      const list = businessMap.get(businessId);
      if (list) list.push(order);
      else businessMap.set(businessId, [order]);
    }
  }

  const reportOrderRows: ReconciledReportOrderRow[] = [];
  const collectibleOrders: CasheaOrder[] = [];
  const collectibleByBusiness = new Map<string, CasheaOrder[]>();

  let matchedCount = 0;
  let minorAmountDifferenceCount = 0;
  let majorAmountDifferenceCount = 0;
  let dateDifferenceCount = 0;
  let alreadyCollectedCount = 0;
  let voidedInAppCount = 0;
  let missingInAppCount = 0;
  let duplicateOrderNumberCount = 0;

  for (const reportOrder of report.orders) {
    const normalizedNumber = normalizeOrderNumber(reportOrder.orderNumber);
    const matchesByBusiness = indexedByOrderNumber.get(normalizedNumber);

    if (!matchesByBusiness || matchesByBusiness.size === 0) {
      missingInAppCount += 1;
      reportOrderRows.push({
        reportOrder,
        status: "missing_in_app",
        appOrder: null,
        business: null,
        duplicateBusinesses: [],
        totalDifferenceUsd: null,
        financedDifferenceUsd: null,
        hasDateDifference: false,
        isCollectible: false,
      });
      continue;
    }

    const activeMatches: Array<{ businessId: string; order: CasheaOrder }> = [];
    const voidedMatches: Array<{ businessId: string; order: CasheaOrder }> = [];

    for (const [businessId, orders] of matchesByBusiness.entries()) {
      for (const order of orders) {
        const matches = order.status === "voided" ? voidedMatches : activeMatches;
        matches.push({ businessId, order });
      }
    }

    if (activeMatches.length > 1) {
      duplicateOrderNumberCount += 1;
      const duplicateBusinesses = Array.from(new Set(activeMatches.map((match) => match.businessId)))
        .map((id) => businessesById.get(id))
        .filter((business): business is Business => Boolean(business));

      reportOrderRows.push({
        reportOrder,
        status: "duplicate_order_number",
        appOrder: null,
        business: null,
        duplicateBusinesses,
        totalDifferenceUsd: null,
        financedDifferenceUsd: null,
        hasDateDifference: false,
        isCollectible: false,
      });
      continue;
    }

    if (activeMatches.length === 0) {
      const preferredVoided = voidedMatches.find((match) => match.businessId === activeBusinessId) ?? voidedMatches[0];
      voidedInAppCount += 1;
      reportOrderRows.push({
        reportOrder,
        status: "voided_in_app",
        appOrder: preferredVoided.order,
        business: businessesById.get(preferredVoided.businessId) ?? null,
        duplicateBusinesses: [],
        totalDifferenceUsd: null,
        financedDifferenceUsd: null,
        hasDateDifference: preferredVoided.order.sale_date !== reportOrder.purchaseDate,
        isCollectible: false,
      });
      continue;
    }

    const { businessId, order: appOrder } = activeMatches[0];
    const business = businessesById.get(businessId) ?? null;
    const totalDiffCents = toCents(appOrder.total_usd) - toCents(reportOrder.totalUsd);
    const financedDiffCents = toCents(appOrder.financed_usd) - toCents(reportOrder.financedUsd);
    const hasDateDifference = appOrder.sale_date !== reportOrder.purchaseDate;

    if (appOrder.status === "collected") {
      alreadyCollectedCount += 1;
      reportOrderRows.push({
        reportOrder,
        status: "already_collected",
        appOrder,
        business,
        duplicateBusinesses: [],
        totalDifferenceUsd: fromCents(totalDiffCents),
        financedDifferenceUsd: fromCents(financedDiffCents),
        hasDateDifference,
        isCollectible: false,
      });
      continue;
    }

    const maxAmountDiffCents = Math.max(Math.abs(totalDiffCents), Math.abs(financedDiffCents));
    let status: ReconciledCasheaOrderStatus;
    if (maxAmountDiffCents <= ORDER_AMOUNT_MATCH_TOLERANCE_CENTS) {
      status = "matched";
      matchedCount += 1;
    } else if (maxAmountDiffCents <= ORDER_AMOUNT_MINOR_DIFFERENCE_MAX_CENTS) {
      status = "minor_amount_difference";
      minorAmountDifferenceCount += 1;
    } else {
      status = "major_amount_difference";
      majorAmountDifferenceCount += 1;
    }

    if (hasDateDifference) dateDifferenceCount += 1;

    collectibleOrders.push(appOrder);
    const businessOrders = collectibleByBusiness.get(businessId);
    if (businessOrders) businessOrders.push(appOrder);
    else collectibleByBusiness.set(businessId, [appOrder]);

    reportOrderRows.push({
      reportOrder,
      status,
      appOrder,
      business,
      duplicateBusinesses: [],
      totalDifferenceUsd: fromCents(totalDiffCents),
      financedDifferenceUsd: fromCents(financedDiffCents),
      hasDateDifference,
      isCollectible: true,
    });
  }

  const pendingOrdersMissingFromReport: PendingAppOrderMissingFromReport[] = [];
  for (const [businessId, orders] of ordersByBusiness.entries()) {
    const business = businessesById.get(businessId);
    if (!business) continue;

    for (const order of orders) {
      if (order.status !== "pending") continue;
      if (order.sale_date < report.periodFrom || order.sale_date > report.periodTo) continue;
      const normalizedNumber = normalizeOrderNumber(order.order_number);
      if (reportOrderNumbers.has(normalizedNumber)) continue;

      pendingOrdersMissingFromReport.push({
        appOrder: order,
        business,
        wasCanceledInSamePeriodReport: samePeriodCanceledNumbers.has(normalizedNumber),
      });
    }
  }

  pendingOrdersMissingFromReport.sort((left, right) => {
    if (left.business.id === activeBusinessId && right.business.id !== activeBusinessId) return -1;
    if (right.business.id === activeBusinessId && left.business.id !== activeBusinessId) return 1;
    return left.appOrder.sale_date.localeCompare(right.appOrder.sale_date);
  });

  const businessGroups: ReconciledBusinessGroup[] = Array.from(collectibleByBusiness.entries())
    .map(([businessId, orders]) => {
      const business = businessesById.get(businessId);
      if (!business) return null;
      const totals = sumCasheaOrders(orders);
      return {
        business,
        orders,
        totals,
        depositNetUsd: totals.expectedNetUsd,
        adjustments: [] as ReportAdjustment[],
      };
    })
    .filter((group): group is ReconciledBusinessGroup => group !== null)
    .sort((left, right) => {
      if (left.business.id === activeBusinessId) return -1;
      if (right.business.id === activeBusinessId) return 1;
      return left.business.name.localeCompare(right.business.name, "es-VE");
    });

  const consolidatedAppTotals = sumCasheaOrders(collectibleOrders);
  const originalNetUsd = fromCents(
    businessGroups.reduce((sum, group) => sum + toCents(group.totals.expectedNetUsd), 0),
  );
  const adjustments = reportAdjustments(report.summary);
  const previous =
    alreadyCollectedCount && adjustments.length
      ? remainingReportAdjustments(reportOrderRows, activeBusinessId, adjustments)
      : null;
  const previouslyCollectedUsd = previous?.paidUsd ?? 0;
  const availableAdjustments = previous?.remaining ?? adjustments;
  const appliedAdjustments =
    (previous || collectibleOrders.length === report.orders.length) && collectibleOrders.length > 0
      ? availableAdjustments.filter((item) => selectedAdjustments.includes(item.key))
      : [];
  distributeAdjustments(businessGroups, appliedAdjustments);
  const depositExpectedNetCents = businessGroups.reduce((sum, group) => sum + toCents(group.depositNetUsd), 0);
  const depositExpectedNetUsd = fromCents(depositExpectedNetCents);

  const appServicesTotalUsd = getCasheaServicesTotalUsd({
    service_fee_usd: consolidatedAppTotals.serviceFeeUsd,
    iva_usd: fromCents(
      toCents(consolidatedAppTotals.ivaUsd) -
        toCents(appliedAdjustments.find((item) => item.key === "iva_withheld")?.amountUsd ?? 0),
    ),
    islr_usd: consolidatedAppTotals.islrUsd,
  });

  const buildComparisonRow = (
    key: FinancialComparisonMetricKey,
    label: string,
    reportUsd: number,
    appUsd: number,
    toleranceCents: number,
    isKey?: boolean,
  ): FinancialComparisonRow => {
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
  };

  const financialComparisonRows: FinancialComparisonRow[] = [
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
    financialComparisonRows.push(
      buildComparisonRow(
        "initialCouponUsd",
        "Cupón de cuota inicial",
        report.summary.initialCouponPaymentUsd,
        consolidatedAppTotals.initialCouponUsd,
        1,
      ),
    );
  }

  financialComparisonRows.push(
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
      previous ? "Neto con depósitos anteriores" : appliedAdjustments.length ? "Neto ajustado" : "Neto esperado",
      report.summary.totalPayableUsd,
      fromCents(depositExpectedNetCents + toCents(previouslyCollectedUsd)),
      CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS,
      true,
    ),
  );

  const hasAnyFinancialComparisonDiscrepancy = financialComparisonRows.some((row) => !row.isWithinTolerance);
  const netDifferenceCents =
    depositExpectedNetCents + toCents(previouslyCollectedUsd) - toCents(report.summary.totalPayableUsd);
  const netDifferenceUsd = fromCents(netDifferenceCents);
  const hasNetDiscrepancy = Math.abs(netDifferenceCents) > CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS;
  const blockingReasons: string[] = [];
  if (duplicateOrderNumberCount > 0) {
    blockingReasons.push("Revisa los números de orden duplicados antes de cobrar.");
  } else if (collectibleOrders.length === 0) {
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
          toCents(item.amountUsd) > businessGroups.reduce((sum, g) => sum + toCents(g.totals.ivaUsd), 0)),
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

  return {
    reportOrderRows,
    pendingOrdersMissingFromReport,
    collectibleOrders,
    businessGroups,
    consolidatedAppTotals,
    originalNetUsd,
    previouslyCollectedUsd,
    availableAdjustments,
    appliedAdjustments,
    depositExpectedNetUsd,
    financialComparisonRows,
    hasAnyFinancialComparisonDiscrepancy,
    netDifferenceUsd,
    hasNetDiscrepancy,
    counts: {
      totalInReport: report.orders.length,
      collectible: collectibleOrders.length,
      matched: matchedCount,
      minorAmountDifference: minorAmountDifferenceCount,
      majorAmountDifference: majorAmountDifferenceCount,
      dateDifference: dateDifferenceCount,
      alreadyCollected: alreadyCollectedCount,
      voidedInApp: voidedInAppCount,
      missingInApp: missingInAppCount,
      duplicateOrderNumber: duplicateOrderNumberCount,
      pendingMissingFromReport: pendingOrdersMissingFromReport.length,
    },
    blockingReasons,
    confirmationReasons,
    canRegisterDeposit: blockingReasons.length === 0,
    requiresExplicitConfirmation: blockingReasons.length === 0 && confirmationReasons.length > 0,
    isMultiBusiness: businessGroups.length > 1,
  };
}
