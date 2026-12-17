import { fromCents, toCents } from "@/utils/money";
import {
  normalizeOrderNumberCell,
  normalizeReportText,
  parseReportCalendarDate,
  readCellText,
  readNumericCell,
  type SpreadsheetSheetData,
} from "./cashea-weekly-report-cells";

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

export function parseWeeklyReportOrdersSheet(sheet: SpreadsheetSheetData): CasheaWeeklyReportOrder[] {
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

export function parseCanceledOrdersSheet(sheet: SpreadsheetSheetData | undefined): CasheaWeeklyReportCanceledOrder[] {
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
