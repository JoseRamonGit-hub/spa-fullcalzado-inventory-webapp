/**
 * @file formatters.ts
 * @description Utility functions for formatting numbers, currency, and dates consistently
 * across the application, localized to Venezuela (es-VE, America/Caracas).
 */

import type { CalendarDateRange } from "@/types";

// ============================================================================
// Constants & Configuration
// ============================================================================
const LOCALE_VE = "es-VE";
const LOCALE_US = "en-US";
const LOCALE_CA = "en-CA"; // Used for YYYY-MM-DD backend format
export const TIMEZONE_CCS = "America/Caracas";

// ============================================================================
// Number & Currency Formatters Options
// ============================================================================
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

const integerFormatter = new Intl.NumberFormat(LOCALE_VE, {
  maximumFractionDigits: 0,
});

const percentFormatter = new Intl.NumberFormat(LOCALE_VE, {
  maximumFractionDigits: 2,
});

// ============================================================================
// Date & Time Formatters Options
// ============================================================================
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

// ============================================================================
// Helper Functions
// ============================================================================
// Shared date input type to avoid repeating
type DateInput = string | Date | number | null;

/**
 * Safely parses a flexible date input into a valid Date object.
 * Returns null if the parsed date is invalid.
 */
function safelyParseDate(date?: DateInput): Date | null {
  if (date === undefined || date === null || date === "") return null;
  const parsed = new Date(date);
  return isNaN(parsed.getTime()) ? null : parsed;
}

// ============================================================================
// Exported Formatting Functions
// ============================================================================

export function formatCurrencyUSD(value: number): string {
  if (typeof value !== "number" || isNaN(value)) return "$0.00";
  return currencyUsdFormatter.format(value);
}

export function formatCurrencyVES(value: number, options?: { includeCurrency?: boolean }): string {
  const formattedValue = typeof value !== "number" || isNaN(value) ? "0,00" : currencyVesFormatter.format(value);
  return options?.includeCurrency === false ? formattedValue : `${formattedValue} Bs.`;
}

export function formatInteger(value: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return integerFormatter.format(value);
}

/** Porcentaje ya expresado sobre 100 (4 → «4 %», 12.5 → «12,5 %»). */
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

/**
 * Serializes a day selected in a calendar without converting its local calendar components to another timezone.
 */
export function formatCalendarDateForBackend(date?: Date): string {
  if (!date || isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Formats a calendar day while preserving the day selected by the user. */
export function formatCalendarDate(date?: Date): string {
  const dateString = formatCalendarDateForBackend(date);
  if (!dateString) return "";

  return calendarDateDisplayFormatter.format(new Date(`${dateString}T00:00:00Z`));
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

export function getCalendarRangeDays(from: string, to: string): number {
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) return 0;

  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_IN_MS) + 1;
}

/** Desplaza una fecha calendario YYYY-MM-DD usando aritmética UTC pura, sin zona horaria local. */
export function shiftCalendarDate(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function nextCalendarDate(dateString: string): string {
  return shiftCalendarDate(dateString, 1);
}

/** Formats a backend YYYY-MM-DD value without applying the browser timezone. */
export function formatCalendarDateString(dateString?: string): string {
  if (!dateString || !CALENDAR_DATE_PATTERN.test(dateString)) return "";

  const date = new Date(`${dateString}T00:00:00Z`);
  return isNaN(date.getTime()) ? "" : calendarDateDisplayFormatter.format(date);
}

export function formatCalendarRangeLabel(from?: string, to?: string, placeholder = "Seleccionar fechas") {
  if (from && to && from !== to) return `${formatCalendarDateString(from)} – ${formatCalendarDateString(to)}`;
  if (from && to) return formatCalendarDateString(from);
  if (from) return `Desde ${formatCalendarDateString(from)}`;
  if (!to) return placeholder;
  return `Hasta ${formatCalendarDateString(to)}`;
}
