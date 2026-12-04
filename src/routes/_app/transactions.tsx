import { TransactionsPage } from "@/features/transactions/page";
import { isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const calendarDate = z.string().refine(isCalendarDate).optional().catch(undefined);

const searchSchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
    date: calendarDate,
  })
  .transform(({ from, to, date }) => normalizeCalendarDateRange({ from: from ?? date, to: to ?? date }));

export const Route = createFileRoute("/_app/transactions")({
  validateSearch: searchSchema,
  component: TransactionsPage,
});
