import { isCalendarDate } from "@/utils/formatters";
import { fromCents, roundCents, toCents } from "@/utils/money";

export type SpreadsheetCellValue = string | number | boolean | Date | null | undefined;

export type SpreadsheetSheetData = {
  sheetName: string;
  rows: readonly (readonly SpreadsheetCellValue[])[];
};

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

export type CasheaWeeklyReportOrder = {
  orderNumber: string;
  purchaseDate: string;
  totalUsd: number;
  financedUsd: number;
  installmentCount: number;
};

export type CasheaWeeklyReportCanceledOrder = {
  orderNumber: string;
  createdDate: string | null;
  canceledDate: string | null;
  totalUsd: number;
  financedUsd: number;
  status: string | null;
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

const REPORT_PERIOD_PATTERN = /per[ií]odo:\s*del\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+hasta\s+(\d{1,2}\/\d{1,2}\/\d{4})/i;
const DAY_MONTH_YEAR_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
const TOTAL_PAYABLE_LABEL_PREFIX = "total a pagar cashea a ";

function normalizeReportText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function stripLeadingSignMarker(normalizedLabel: string): string {
  return normalizedLabel.replace(/^\([+-]\)\s*/, "").trim();
}

function readCellText(cell: SpreadsheetCellValue): string {
  if (cell == null) return "";
  if (typeof cell === "string") return cell.replace(/\s+/g, " ").trim();
  if (typeof cell === "number" && Number.isFinite(cell)) return String(cell);
  return "";
}

function readNumericCell(cell: SpreadsheetCellValue): number | null {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  if (typeof cell !== "string") return null;
  const cleaned = cell.replace(/[$\s]/g, "").trim();
  if (!cleaned) return null;
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  const normalized =
    lastComma >= 0 && lastDot >= 0
      ? lastComma > lastDot
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "")
      : lastComma >= 0
        ? cleaned.replace(",", ".")
        : cleaned;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseReportCalendarDate(cell: SpreadsheetCellValue): string | null {
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const year = cell.getUTCFullYear();
    const month = String(cell.getUTCMonth() + 1).padStart(2, "0");
    const day = String(cell.getUTCDate()).padStart(2, "0");
    const iso = `${year}-${month}-${day}`;
    return isCalendarDate(iso) ? iso : null;
  }

  const text = readCellText(cell);
  if (!text) return null;
  if (isCalendarDate(text)) return text;

  const match = DAY_MONTH_YEAR_PATTERN.exec(text);
  if (!match) return null;
  const [, rawDay, rawMonth, year] = match;
  const iso = `${year}-${rawMonth.padStart(2, "0")}-${rawDay.padStart(2, "0")}`;
  return isCalendarDate(iso) ? iso : null;
}

function normalizeOrderNumberCell(cell: SpreadsheetCellValue): string | null {
  if (typeof cell === "number" && Number.isFinite(cell)) {
    return String(Math.trunc(cell));
  }
  const text = readCellText(cell).replace(/^#+/, "").trim();
  return text ? text : null;
}

function findSheetByNormalizedName(
  sheets: readonly SpreadsheetSheetData[],
  matcher: (normalizedName: string) => boolean,
): SpreadsheetSheetData | undefined {
  return sheets.find((sheet) => matcher(normalizeReportText(sheet.sheetName)));
}

function extractPeriodAndAlly(rows: readonly (readonly SpreadsheetCellValue[])[]): {
  allyName: string | null;
  periodFrom: string | null;
  periodTo: string | null;
} {
  let allyName: string | null = null;
  let periodFrom: string | null = null;
  let periodTo: string | null = null;
  let seenReportTitle = false;

  for (const row of rows) {
    for (const cell of row) {
      const text = readCellText(cell);
      if (!text) continue;

      const periodMatch = REPORT_PERIOD_PATTERN.exec(text);
      if (periodMatch) {
        periodFrom = parseReportCalendarDate(periodMatch[1]);
        periodTo = parseReportCalendarDate(periodMatch[2]);
        continue;
      }

      const normalized = normalizeReportText(text);
      if (normalized.includes("reporte factoring")) {
        seenReportTitle = true;
        continue;
      }

      if (
        seenReportTitle &&
        !allyName &&
        !normalized.startsWith("periodo") &&
        !normalized.startsWith("expresado en") &&
        !normalized.startsWith("grupo cashea")
      ) {
        allyName = text;
      }
    }
  }

  return { allyName, periodFrom, periodTo };
}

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

function parseWeeklyReportOrdersSheet(sheet: SpreadsheetSheetData): CasheaWeeklyReportOrder[] {
  let headerRowIndex = -1;
  let purchaseDateColumnIndex = -1;
  let orderNumberColumnIndex = -1;
  let orderTotalColumnIndex = -1;
  let financedColumnIndex = -1;

  for (let rowIndex = 0; rowIndex < sheet.rows.length; rowIndex++) {
    const row = sheet.rows[rowIndex];
    let foundDate = -1;
    let foundOrderNumber = -1;
    let foundOrderTotal = -1;
    let foundFinanced = -1;

    for (let colIndex = 0; colIndex < row.length; colIndex++) {
      const normalized = normalizeReportText(readCellText(row[colIndex]));
      if (normalized === "fecha de compra") foundDate = colIndex;
      else if (normalized === "numero de orden") foundOrderNumber = colIndex;
      else if (normalized === "monto total de la orden") foundOrderTotal = colIndex;
      else if (normalized === "monto financiado") foundFinanced = colIndex;
    }

    if (foundDate >= 0 && foundOrderNumber >= 0 && foundOrderTotal >= 0 && foundFinanced >= 0) {
      headerRowIndex = rowIndex;
      purchaseDateColumnIndex = foundDate;
      orderNumberColumnIndex = foundOrderNumber;
      orderTotalColumnIndex = foundOrderTotal;
      financedColumnIndex = foundFinanced;
      break;
    }
  }

  if (headerRowIndex === -1) {
    throw new Error("No pudimos encontrar el encabezado de órdenes en la hoja «Órdenes_FCB».");
  }

  type AccumulatedOrder = {
    orderNumber: string;
    purchaseDate: string;
    totalCents: number;
    financedCents: number;
    installmentCount: number;
  };

  const ordersByNumber = new Map<string, AccumulatedOrder>();

  for (let rowIndex = headerRowIndex + 1; rowIndex < sheet.rows.length; rowIndex++) {
    const row = sheet.rows[rowIndex];
    const orderNumber = normalizeOrderNumberCell(row[orderNumberColumnIndex]);
    const purchaseDate = parseReportCalendarDate(row[purchaseDateColumnIndex]);
    const totalUsd = readNumericCell(row[orderTotalColumnIndex]);
    const installmentFinancedUsd = readNumericCell(row[financedColumnIndex]);

    const isBlankRow = !orderNumber && !purchaseDate && totalUsd === null && installmentFinancedUsd === null;
    if (isBlankRow) continue;

    if (!orderNumber || !purchaseDate || totalUsd === null || installmentFinancedUsd === null) {
      throw new Error(`Fila incompleta o inválida en la hoja «Órdenes_FCB» (fila ${rowIndex + 1}).`);
    }

    const totalCents = toCents(totalUsd);
    const installmentFinancedCents = toCents(installmentFinancedUsd);
    const existing = ordersByNumber.get(orderNumber);

    if (existing) {
      if (Math.abs(existing.totalCents - totalCents) > 1) {
        throw new Error(`La orden #${orderNumber} tiene totales inconsistentes entre sus cuotas en «Órdenes_FCB».`);
      }
      existing.financedCents += installmentFinancedCents;
      existing.installmentCount += 1;
    } else {
      ordersByNumber.set(orderNumber, {
        orderNumber,
        purchaseDate,
        totalCents,
        financedCents: installmentFinancedCents,
        installmentCount: 1,
      });
    }
  }

  return Array.from(ordersByNumber.values(), (entry) => ({
    orderNumber: entry.orderNumber,
    purchaseDate: entry.purchaseDate,
    totalUsd: fromCents(entry.totalCents),
    financedUsd: fromCents(entry.financedCents),
    installmentCount: entry.installmentCount,
  }));
}

function parseCanceledOrdersSheet(sheet: SpreadsheetSheetData | undefined): CasheaWeeklyReportCanceledOrder[] {
  if (!sheet) return [];

  let headerRowIndex = -1;
  let orderNumberColumnIndex = -1;
  let createdDateColumnIndex = -1;
  let canceledDateColumnIndex = -1;
  let orderTotalColumnIndex = -1;
  let financedColumnIndex = -1;
  let statusColumnIndex = -1;

  for (let rowIndex = 0; rowIndex < sheet.rows.length; rowIndex++) {
    const row = sheet.rows[rowIndex];
    let foundOrderNumber = -1;
    let foundCreatedDate = -1;
    let foundCanceledDate = -1;
    let foundOrderTotal = -1;
    let foundFinanced = -1;
    let foundStatus = -1;

    for (let colIndex = 0; colIndex < row.length; colIndex++) {
      const normalized = normalizeReportText(readCellText(row[colIndex]));
      if (normalized === "numero de orden") foundOrderNumber = colIndex;
      else if (normalized === "fecha de creacion") foundCreatedDate = colIndex;
      else if (normalized === "fecha de cancelacion") foundCanceledDate = colIndex;
      else if (normalized === "monto de orden" || normalized === "monto total de la orden") foundOrderTotal = colIndex;
      else if (normalized === "monto financiado") foundFinanced = colIndex;
      else if (normalized === "estado de orden") foundStatus = colIndex;
    }

    if (foundOrderNumber >= 0 && foundFinanced >= 0) {
      headerRowIndex = rowIndex;
      orderNumberColumnIndex = foundOrderNumber;
      createdDateColumnIndex = foundCreatedDate;
      canceledDateColumnIndex = foundCanceledDate;
      orderTotalColumnIndex = foundOrderTotal;
      financedColumnIndex = foundFinanced;
      statusColumnIndex = foundStatus;
      break;
    }
  }

  if (headerRowIndex === -1) return [];

  type AccumulatedCanceled = {
    orderNumber: string;
    createdDate: string | null;
    canceledDate: string | null;
    totalCents: number;
    financedCents: number;
    status: string | null;
  };

  const itemsByOrderNumber = new Map<string, AccumulatedCanceled>();

  for (let rowIndex = headerRowIndex + 1; rowIndex < sheet.rows.length; rowIndex++) {
    const row = sheet.rows[rowIndex];
    const orderNumber = normalizeOrderNumberCell(row[orderNumberColumnIndex]);
    if (!orderNumber || !/\d/.test(orderNumber) || normalizeReportText(orderNumber).startsWith("total")) continue;

    const totalUsd = orderTotalColumnIndex >= 0 ? (readNumericCell(row[orderTotalColumnIndex]) ?? 0) : 0;
    const financedUsd = readNumericCell(row[financedColumnIndex]) ?? 0;
    const createdDate = createdDateColumnIndex >= 0 ? parseReportCalendarDate(row[createdDateColumnIndex]) : null;
    const canceledDate = canceledDateColumnIndex >= 0 ? parseReportCalendarDate(row[canceledDateColumnIndex]) : null;
    const statusText = statusColumnIndex >= 0 ? readCellText(row[statusColumnIndex]) || null : null;

    const existing = itemsByOrderNumber.get(orderNumber);
    if (existing) {
      existing.financedCents += toCents(financedUsd);
    } else {
      itemsByOrderNumber.set(orderNumber, {
        orderNumber,
        createdDate,
        canceledDate,
        totalCents: toCents(totalUsd),
        financedCents: toCents(financedUsd),
        status: statusText,
      });
    }
  }

  return Array.from(itemsByOrderNumber.values(), (entry) => ({
    orderNumber: entry.orderNumber,
    createdDate: entry.createdDate,
    canceledDate: entry.canceledDate,
    totalUsd: fromCents(entry.totalCents),
    financedUsd: fromCents(entry.financedCents),
    status: entry.status,
  }));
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
