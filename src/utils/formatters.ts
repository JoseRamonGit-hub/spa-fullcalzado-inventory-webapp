import type { CalendarDateRange } from "@/types";
import { roundCents, roundRate } from "./money";

const LOCALE_VE = "es-VE";
const LOCALE_US = "en-US";
const LOCALE_CA = "en-CA";
export const TIMEZONE_CCS = "America/Caracas";

const currencyUsdFormatter = new Intl.NumberFormat(LOCALE_US, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const currencyVesFormatter = new Intl.NumberFormat(LOCALE_VE, {
  style: "decimal",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const exchangeRateFormatter = new Intl.NumberFormat(LOCALE_VE, {
  style: "decimal",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

const integerFormatter = new Intl.NumberFormat(LOCALE_VE, {
  maximumFractionDigits: 0,
});

const percentFormatter = new Intl.NumberFormat(LOCALE_VE, {
  maximumFractionDigits: 2,
});

const dateDisplayFormatter = new Intl.DateTimeFormat(LOCALE_VE, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: TIMEZONE_CCS,
});

const timeDisplayFormatter = new Intl.DateTimeFormat(LOCALE_VE, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
  timeZone: TIMEZONE_CCS,
});

const dateBackendFormatter = new Intl.DateTimeFormat(LOCALE_CA, {
  timeZone: TIMEZONE_CCS,
});

const calendarDateDisplayFormatter = new Intl.DateTimeFormat(LOCALE_VE, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

type DateInput = string | Date | number | null;

function safelyParseDate(date?: DateInput): Date | null {
  if (date === undefined || date === null || date === "") return null;
  const parsed = new Date(date);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatCurrencyUSD(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "$0.00";
  return currencyUsdFormatter.format(roundCents(value));
}

export function formatCurrencyVES(value: number, options?: { includeCurrency?: boolean }): string {
  const formattedValue =
    typeof value !== "number" || !Number.isFinite(value) ? "0,00" : currencyVesFormatter.format(roundCents(value));
  return options?.includeCurrency === false ? formattedValue : `${formattedValue} Bs.`;
}

export function formatExchangeRate(value: number, options?: { includeCurrency?: boolean }): string {
  const formattedValue =
    typeof value !== "number" || !Number.isFinite(value) ? "0,00" : exchangeRateFormatter.format(roundRate(value));
  return options?.includeCurrency === false ? formattedValue : `${formattedValue} Bs.`;
}

export function formatInteger(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return integerFormatter.format(value);
}

export function formatPercent(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0 %";
  return `${percentFormatter.format(value)} %`;
}

export function formatDate(dateInput?: DateInput): string {
  const date = safelyParseDate(dateInput);
  return date ? dateDisplayFormatter.format(date) : "";
}

export function formatDateTime(dateInput?: DateInput): string {
  const date = safelyParseDate(dateInput);
  return date ? `${dateDisplayFormatter.format(date)} · ${timeDisplayFormatter.format(date)}` : "";
}

export function formatTime(dateInput?: DateInput): string {
  const date = safelyParseDate(dateInput);
  return date ? timeDisplayFormatter.format(date) : "";
}

export function formatDateForBackend(dateInput?: DateInput): string {
  const date = safelyParseDate(dateInput);
  return date ? dateBackendFormatter.format(date) : "";
}

export function formatCalendarDateForBackend(date?: Date): string {
  if (!date || isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const CALENDAR_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_IN_MS = 86_400_000;

export function isCalendarDate(value: string | undefined): value is string {
  if (!value || !CALENDAR_DATE_PATTERN.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  if (year < 1900) return false;

  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function parseCalendarDate(value: string | undefined): Date | undefined {
  if (!isCalendarDate(value)) return undefined;

  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function normalizeCalendarDateRange(range?: CalendarDateRange): CalendarDateRange {
  let from = isCalendarDate(range?.from) ? range.from : undefined;
  let to = isCalendarDate(range?.to) ? range.to : undefined;

  if (from && to && from > to) [from, to] = [to, from];

  return { from, to };
}

export function getSingleCalendarDate(range?: CalendarDateRange): string | undefined {
  return range?.from && range.to && range.from === range.to ? range.from : undefined;
}

export function getCalendarDateDiffDays(from: string, to: string): number | null {
  if (!isCalendarDate(from) || !isCalendarDate(to)) return null;

  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_IN_MS);
}

export function getCalendarRangeDays(from: string, to: string): number {
  const diffDays = getCalendarDateDiffDays(from, to);
  return diffDays !== null && diffDays >= 0 ? diffDays + 1 : 0;
}

export function shiftCalendarDate(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function nextCalendarDate(dateString: string): string {
  return shiftCalendarDate(dateString, 1);
}

export function formatCalendarDateString(dateString?: string): string {
  if (!dateString || !CALENDAR_DATE_PATTERN.test(dateString)) return "";

  const date = new Date(`${dateString}T00:00:00Z`);
  return isNaN(date.getTime()) ? "" : calendarDateDisplayFormatter.format(date);
}

export function formatCompactCalendarRange(from: string, to: string) {
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return formatCalendarRangeLabel(from, to);
  return calendarDateDisplayFormatter.formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`));
}

export function formatCalendarRangeLabel(from?: string, to?: string, placeholder = "Seleccionar fechas") {
  if (from && to && from !== to) return `${formatCalendarDateString(from)} – ${formatCalendarDateString(to)}`;
  if (from && to) return formatCalendarDateString(from);
  if (from) return `Desde ${formatCalendarDateString(from)}`;
  if (!to) return placeholder;
  return `Hasta ${formatCalendarDateString(to)}`;
}
