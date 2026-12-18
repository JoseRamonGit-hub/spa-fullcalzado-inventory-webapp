import type { Business, CasheaAdjustmentKey, CasheaOrder } from "@/types";
import { fromCents, toCents } from "@/utils/money";
import { sumCasheaOrders } from "../data/cashea-receivables";
import {
  buildFinancialComparisonRows,
  CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS,
  distributeAdjustments,
  evaluateReconciliationReadiness,
  ORDER_AMOUNT_MATCH_TOLERANCE_CENTS,
  ORDER_AMOUNT_MINOR_DIFFERENCE_MAX_CENTS,
  prorateReceivedVesAcrossBusinesses,
  reconcilePreviousDeposits,
  type ReceivedVesBusinessAllocation,
  type ReceivedVesProrationShare,
} from "./cashea-reconciliation-settlement";
import { reportAdjustments, type ReportAdjustment } from "./cashea-report-adjustments";
import type { CasheaWeeklyReportOrder, ParsedCasheaWeeklyReport } from "./parse-cashea-weekly-report";

export { prorateReceivedVesAcrossBusinesses, type ReceivedVesBusinessAllocation, type ReceivedVesProrationShare };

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
  allOrdersCollected: boolean;
  canRegisterDeposit: boolean;
  requiresExplicitConfirmation: boolean;
  isMultiBusiness: boolean;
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
  const allOrdersCollected = report.orders.length > 0 && alreadyCollectedCount === report.orders.length;
  const adjustments = allOrdersCollected ? [] : reportAdjustments(report.summary);
  const previous =
    allOrdersCollected || (alreadyCollectedCount && adjustments.length)
      ? reconcilePreviousDeposits(reportOrderRows, activeBusinessId, adjustments)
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

  const financialComparisonRows = allOrdersCollected
    ? []
    : buildFinancialComparisonRows({
        report,
        consolidatedAppTotals,
        appliedAdjustments,
        depositExpectedNetCents,
        previouslyCollectedUsd,
        hasPreviousPartialDeposits: Boolean(previous),
      });

  const hasAnyFinancialComparisonDiscrepancy = financialComparisonRows.some((row) => !row.isWithinTolerance);
  const netDifferenceCents =
    allOrdersCollected && !previous
      ? 0
      : depositExpectedNetCents + toCents(previouslyCollectedUsd) - toCents(report.summary.totalPayableUsd);
  const netDifferenceUsd = fromCents(netDifferenceCents);
  const hasNetDiscrepancy = Math.abs(netDifferenceCents) > CONSOLIDATED_NET_ROUNDING_TOLERANCE_CENTS;

  const { blockingReasons, confirmationReasons } = allOrdersCollected
    ? { blockingReasons: [], confirmationReasons: [] }
    : evaluateReconciliationReadiness({
        report,
        collectibleOrdersCount: collectibleOrders.length,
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
      });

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
    allOrdersCollected,
    canRegisterDeposit: !allOrdersCollected && blockingReasons.length === 0,
    requiresExplicitConfirmation: blockingReasons.length === 0 && confirmationReasons.length > 0,
    isMultiBusiness: businessGroups.length > 1,
  };
}
