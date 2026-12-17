import { roundCents, toCents } from "@/utils/money";
import {
  extractPeriodAndAlly,
  findSheetByNormalizedName,
  normalizeReportText,
  readCellText,
  readNumericCell,
  stripLeadingSignMarker,
  type SpreadsheetCellValue,
  type SpreadsheetSheetData,
} from "./weekly-report-parser/cashea-weekly-report-cells";
import {
  parseCanceledOrdersSheet,
  parseWeeklyReportOrdersSheet,
  type CasheaWeeklyReportCanceledOrder,
  type CasheaWeeklyReportOrder,
} from "./weekly-report-parser/parse-cashea-weekly-report-orders";

export type { CasheaWeeklyReportCanceledOrder, CasheaWeeklyReportOrder, SpreadsheetCellValue, SpreadsheetSheetData };

export type CasheaWeeklyReportSummary = {
  totalSalesUsd: number;
  paidInStoreUsd: number;
  financedUsd: number;
  financedRatio: number | null;
  serviceFeeUsd: number;
  ivaUsd: number;
  ivaWithheldUsd: number;
  ivaPayableUsd: number;
  islrWithheldUsd: number;
  totalTechnologicalServicesUsd: number;
  purchasedOrdersUsd: number;
  financedToDisburseUsd: number;
  advanceDiscountUsd: number;
  totalToDisburseFromOrdersUsd: number;
  priorPeriodCanceledFinancedUsd: number;
  priorPeriodDiscountAdjustmentUsd: number;
  priorPeriodCancellationSubtotalUsd: number;
  priorPeriodCanceledServicesRefundUsd: number;
  priorPeriodTotalAdjustmentsUsd: number;
  bankErrorsAdjustmentUsd: number;
  initialCouponPaymentUsd: number;
  initialCouponReversalUsd: number;
  totalPayableUsd: number;
};

export type CasheaWeeklyReportServiceDetails = {
  storeCommissionPct: number | null;
  totalCommissionsUsd: number | null;
  userRefundIncidencesUsd: number;
  totalIncidencesUsd: number;
};

export type CasheaWeeklyReportAlerts = {
  hasPriorPeriodAdjustments: boolean;
  hasSamePeriodCanceledOrders: boolean;
  hasBankErrorsAdjustment: boolean;
  hasInitialCouponReversal: boolean;
  hasIvaWithholding: boolean;
  hasServiceIncidences: boolean;
  hasInternalOrdersTotalMismatch: boolean;
  hasAnyAlert: boolean;
};

export type ParsedCasheaWeeklyReport = {
  allyName: string;
  periodFrom: string;
  periodTo: string;
  summary: CasheaWeeklyReportSummary;
  serviceDetails: CasheaWeeklyReportServiceDetails;
  orders: CasheaWeeklyReportOrder[];
  priorPeriodAdjustmentOrders: CasheaWeeklyReportCanceledOrder[];
  samePeriodCanceledOrders: CasheaWeeklyReportCanceledOrder[];
  alerts: CasheaWeeklyReportAlerts;
};

const TOTAL_PAYABLE_LABEL_PREFIX = "total a pagar cashea a ";

function parseWeeklySummarySheet(sheet: SpreadsheetSheetData): {
  allyName: string;
  periodFrom: string;
  periodTo: string;
  summary: CasheaWeeklyReportSummary;
} {
  const header = extractPeriodAndAlly(sheet.rows);
  if (!header.periodFrom || !header.periodTo) {
    throw new Error("No pudimos leer el período del Reporte semanal Cashea en la hoja «Reporte Semanal».");
  }

  let totalSalesUsd: number | null = null;
  let paidInStoreUsd: number | null = null;
  let financedUsd: number | null = null;
  let financedRatio: number | null = null;
  let serviceFeeUsd = 0;
  let ivaUsd = 0;
  let ivaWithheldUsd = 0;
  let ivaPayableUsd = 0;
  let islrWithheldUsd = 0;
  let totalTechnologicalServicesUsd = 0;
  let purchasedOrdersUsd = 0;
  let financedToDisburseUsd = 0;
  let advanceDiscountUsd = 0;
  let totalToDisburseFromOrdersUsd = 0;
  let priorPeriodCanceledFinancedUsd = 0;
  let priorPeriodDiscountAdjustmentUsd = 0;
  let priorPeriodCancellationSubtotalUsd = 0;
  let priorPeriodCanceledServicesRefundUsd = 0;
  let priorPeriodTotalAdjustmentsUsd = 0;
  let bankErrorsAdjustmentUsd = 0;
  let initialCouponPaymentUsd = 0;
  let initialCouponReversalUsd = 0;
  let totalPayableUsd: number | null = null;
  let fallbackAllyName: string | null = null;

  for (const row of sheet.rows) {
    let rawLabel = "";
    let numericValue: number | null = null;

    for (const cell of row) {
      if (!rawLabel) {
        const text = readCellText(cell);
        if (text && readNumericCell(cell) === null) {
          rawLabel = text;
          continue;
        }
      }
      const parsedNumber = readNumericCell(cell);
      if (parsedNumber !== null) {
        numericValue = parsedNumber;
      }
    }

    if (!rawLabel || numericValue === null) continue;

    const normalized = normalizeReportText(rawLabel);
    const cleanLabel = stripLeadingSignMarker(normalized);

    if (cleanLabel.startsWith("ventas totales")) {
      totalSalesUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("monto pagado en caja")) {
      paidInStoreUsd = roundCents(numericValue);
    } else if (cleanLabel === "monto financiado" || cleanLabel === "monto financiado al usuario") {
      financedUsd = roundCents(numericValue);
    } else if (cleanLabel === "porcentaje financiado") {
      financedRatio = numericValue;
    } else if (cleanLabel === "servicios prestados") {
      serviceFeeUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("iva retenido por aliado")) {
      ivaWithheldUsd = roundCents(Math.abs(numericValue));
    } else if (cleanLabel.includes("iva a pagar a cashea")) {
      ivaPayableUsd = roundCents(numericValue);
    } else if (/^iva\s+\d/.test(cleanLabel)) {
      ivaUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("islr retenido")) {
      islrWithheldUsd = roundCents(numericValue);
    } else if (cleanLabel === "total servicios tecnologicos") {
      totalTechnologicalServicesUsd = roundCents(numericValue);
    } else if (cleanLabel === "compra de ordenes del periodo") {
      purchasedOrdersUsd = roundCents(numericValue);
    } else if (cleanLabel === "monto financiado a desembolsar") {
      financedToDisburseUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("descuento sobre") && cleanLabel.includes("monto financiado")) {
      advanceDiscountUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("total a desembolsar de ordenes compradas")) {
      totalToDisburseFromOrdersUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("monto financiado ordenes canceladas")) {
      priorPeriodCanceledFinancedUsd = roundCents(numericValue);
    } else if (cleanLabel === "ajuste de descuento") {
      priorPeriodDiscountAdjustmentUsd = roundCents(numericValue);
    } else if (
      cleanLabel.includes("sub-total ajustes por cancelaciones") ||
      cleanLabel.includes("subtotal ajustes por cancelaciones")
    ) {
      priorPeriodCancellationSubtotalUsd = roundCents(numericValue);
    } else if (cleanLabel === "ordenes canceladas") {
      priorPeriodCanceledServicesRefundUsd = roundCents(numericValue);
    } else if (cleanLabel === "total ajustes por cancelaciones") {
      priorPeriodTotalAdjustmentsUsd = roundCents(
        normalized.startsWith("(+)") ? -Math.abs(numericValue) : numericValue,
      );
    } else if (cleanLabel.includes("errores bancarios")) {
      bankErrorsAdjustmentUsd = roundCents(normalized.startsWith("(+)") ? -Math.abs(numericValue) : numericValue);
    } else if (cleanLabel.includes("pago") && cleanLabel.includes("cupon") && cleanLabel.includes("cuota inicial")) {
      initialCouponPaymentUsd = roundCents(numericValue);
    } else if (cleanLabel.includes("reverso") && cleanLabel.includes("cupon") && cleanLabel.includes("cuota inicial")) {
      initialCouponReversalUsd = roundCents(Math.abs(numericValue));
    } else if (cleanLabel.startsWith(TOTAL_PAYABLE_LABEL_PREFIX)) {
      totalPayableUsd = roundCents(numericValue);
      const rawPrefixMatch = /total a pagar cashea a\s+(.+)$/i.exec(rawLabel);
      if (rawPrefixMatch?.[1]) {
        fallbackAllyName = rawPrefixMatch[1].trim();
      }
    }
  }

  if (totalSalesUsd === null || paidInStoreUsd === null || financedUsd === null || totalPayableUsd === null) {
    throw new Error("No pudimos leer los totales financieros requeridos en la hoja «Reporte Semanal».");
  }

  return {
    allyName: header.allyName ?? fallbackAllyName ?? "Aliado no especificado",
    periodFrom: header.periodFrom,
    periodTo: header.periodTo,
    summary: {
      totalSalesUsd,
      paidInStoreUsd,
      financedUsd,
      financedRatio,
      serviceFeeUsd,
      ivaUsd,
      ivaWithheldUsd,
      ivaPayableUsd,
      islrWithheldUsd,
      totalTechnologicalServicesUsd,
      purchasedOrdersUsd,
      financedToDisburseUsd,
      advanceDiscountUsd,
      totalToDisburseFromOrdersUsd,
      priorPeriodCanceledFinancedUsd,
      priorPeriodDiscountAdjustmentUsd,
      priorPeriodCancellationSubtotalUsd,
      priorPeriodCanceledServicesRefundUsd,
      priorPeriodTotalAdjustmentsUsd,
      bankErrorsAdjustmentUsd,
      initialCouponPaymentUsd,
      initialCouponReversalUsd,
      totalPayableUsd,
    },
  };
}

function parseServiceDetailsSheet(sheet: SpreadsheetSheetData | undefined): CasheaWeeklyReportServiceDetails {
  const details: CasheaWeeklyReportServiceDetails = {
    storeCommissionPct: null,
    totalCommissionsUsd: null,
    userRefundIncidencesUsd: 0,
    totalIncidencesUsd: 0,
  };
  if (!sheet) return details;

  for (const row of sheet.rows) {
    let rawLabel = "";
    const numbers: number[] = [];

    for (const cell of row) {
      if (!rawLabel) {
        const text = readCellText(cell);
        if (text && readNumericCell(cell) === null) {
          rawLabel = text;
          continue;
        }
      }
      const parsedNumber = readNumericCell(cell);
      if (parsedNumber !== null) numbers.push(parsedNumber);
    }

    if (!rawLabel || numbers.length === 0) continue;
    const normalized = normalizeReportText(rawLabel);

    if (normalized === "tienda") {
      const rate = numbers[0];
      details.storeCommissionPct = roundCents(rate <= 1 ? rate * 100 : rate);
    } else if (normalized === "total comisiones") {
      details.totalCommissionsUsd = roundCents(numbers[numbers.length - 1]);
    } else if (normalized.includes("devolucion de usuarios")) {
      details.userRefundIncidencesUsd = roundCents(numbers[numbers.length - 1]);
    } else if (normalized === "total incidencias") {
      details.totalIncidencesUsd = roundCents(numbers[numbers.length - 1]);
    }
  }

  return details;
}

export function parseCasheaWeeklyReportWorkbook(sheets: readonly SpreadsheetSheetData[]): ParsedCasheaWeeklyReport {
  const summarySheet = findSheetByNormalizedName(sheets, (name) => name === "reporte semanal");
  const ordersSheet = findSheetByNormalizedName(sheets, (name) => name === "ordenes_fcb" || name === "ordenes fcb");

  if (!summarySheet || !ordersSheet) {
    throw new Error(
      "Este archivo no corresponde a un Reporte semanal Cashea (faltan las hojas «Reporte Semanal» o «Órdenes_FCB»).",
    );
  }

  const serviceSheet = findSheetByNormalizedName(sheets, (name) => name === "servicios prestados");
  const adjustmentsSheet = findSheetByNormalizedName(sheets, (name) => name === "ajustes");
  const samePeriodCanceledSheet = findSheetByNormalizedName(sheets, (name) =>
    name.startsWith("ordenes canceladas dentro del"),
  );

  const { allyName, periodFrom, periodTo, summary } = parseWeeklySummarySheet(summarySheet);
  const serviceDetails = parseServiceDetailsSheet(serviceSheet);
  const orders = parseWeeklyReportOrdersSheet(ordersSheet);
  const priorPeriodAdjustmentOrders = parseCanceledOrdersSheet(adjustmentsSheet);
  const samePeriodCanceledOrders = parseCanceledOrdersSheet(samePeriodCanceledSheet);

  const ordersTotalCents = orders.reduce((acc, order) => acc + toCents(order.totalUsd), 0);
  const ordersFinancedCents = orders.reduce((acc, order) => acc + toCents(order.financedUsd), 0);

  const hasPriorPeriodAdjustments =
    priorPeriodAdjustmentOrders.length > 0 ||
    summary.priorPeriodTotalAdjustmentsUsd !== 0 ||
    summary.priorPeriodCanceledFinancedUsd !== 0 ||
    summary.priorPeriodDiscountAdjustmentUsd !== 0 ||
    summary.priorPeriodCanceledServicesRefundUsd !== 0;
  const hasSamePeriodCanceledOrders = samePeriodCanceledOrders.length > 0;
  const hasBankErrorsAdjustment = summary.bankErrorsAdjustmentUsd !== 0;
  const hasInitialCouponReversal = summary.initialCouponReversalUsd !== 0;
  const hasIvaWithholding = summary.ivaWithheldUsd !== 0;
  const hasServiceIncidences = serviceDetails.totalIncidencesUsd !== 0 || serviceDetails.userRefundIncidencesUsd !== 0;
  const hasInternalOrdersTotalMismatch =
    Math.abs(ordersTotalCents - toCents(summary.totalSalesUsd)) > 1 ||
    Math.abs(ordersFinancedCents - toCents(summary.financedUsd)) > 1;

  const alerts: CasheaWeeklyReportAlerts = {
    hasPriorPeriodAdjustments,
    hasSamePeriodCanceledOrders,
    hasBankErrorsAdjustment,
    hasInitialCouponReversal,
    hasIvaWithholding,
    hasServiceIncidences,
    hasInternalOrdersTotalMismatch,
    hasAnyAlert:
      hasPriorPeriodAdjustments ||
      hasSamePeriodCanceledOrders ||
      hasBankErrorsAdjustment ||
      hasInitialCouponReversal ||
      hasIvaWithholding ||
      hasServiceIncidences ||
      hasInternalOrdersTotalMismatch,
  };

  return {
    allyName,
    periodFrom,
    periodTo,
    summary,
    serviceDetails,
    orders,
    priorPeriodAdjustmentOrders,
    samePeriodCanceledOrders,
    alerts,
  };
}
