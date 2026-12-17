import { isCalendarDate } from "@/utils/formatters";

export type SpreadsheetCellValue = string | number | boolean | Date | null | undefined;

export type SpreadsheetSheetData = {
  sheetName: string;
  rows: readonly (readonly SpreadsheetCellValue[])[];
};

const REPORT_PERIOD_PATTERN = /per[ií]odo:\s*del\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+hasta\s+(\d{1,2}\/\d{1,2}\/\d{4})/i;
const DAY_MONTH_YEAR_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export function normalizeReportText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function stripLeadingSignMarker(normalizedLabel: string): string {
  return normalizedLabel.replace(/^\([+-]\)\s*/, "").trim();
}

export function readCellText(cell: SpreadsheetCellValue): string {
  if (cell == null) return "";
  if (typeof cell === "string") return cell.replace(/\s+/g, " ").trim();
  if (typeof cell === "number" && Number.isFinite(cell)) return String(cell);
  return "";
}

export function readNumericCell(cell: SpreadsheetCellValue): number | null {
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

export function parseReportCalendarDate(cell: SpreadsheetCellValue): string | null {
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

export function normalizeOrderNumberCell(cell: SpreadsheetCellValue): string | null {
  if (typeof cell === "number" && Number.isFinite(cell)) {
    return String(Math.trunc(cell));
  }
  const text = readCellText(cell).replace(/^#+/, "").trim();
  return text ? text : null;
}

export function findSheetByNormalizedName(
  sheets: readonly SpreadsheetSheetData[],
  matcher: (normalizedName: string) => boolean,
): SpreadsheetSheetData | undefined {
  return sheets.find((sheet) => matcher(normalizeReportText(sheet.sheetName)));
}

export function extractPeriodAndAlly(rows: readonly (readonly SpreadsheetCellValue[])[]): {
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
