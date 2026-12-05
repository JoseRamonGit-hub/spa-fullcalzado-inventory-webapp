import { z } from "zod";
import type { CalendarDateRange } from "@/types";
import { isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";

export const calendarDateSearchField = z.string().refine(isCalendarDate).optional().catch(undefined);

export const calendarDateRangeSearchFields = {
  from: calendarDateSearchField,
  to: calendarDateSearchField,
  date: calendarDateSearchField,
};

export type LegacyCalendarDateRangeSearch = CalendarDateRange & {
  date?: string;
};

export function resolveCalendarDateRangeSearch({ from, to, date }: LegacyCalendarDateRangeSearch): CalendarDateRange {
  return normalizeCalendarDateRange({ from: from ?? date, to: to ?? date });
}

export const calendarDateRangeSearchSchema = z
  .object(calendarDateRangeSearchFields)
  .transform(resolveCalendarDateRangeSearch);
