import { CashClosesPage } from "@/features/cash-closes/page";
import { isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const calendarDate = z.string().refine(isCalendarDate).optional().catch(undefined);

const searchSchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
    date: calendarDate,
    cashCloseId: z.string().min(1).optional().catch(undefined),
  })
  .transform(({ from, to, date, cashCloseId }) => {
    const range = normalizeCalendarDateRange({ from: from ?? date, to: to ?? date });
    return { ...range, cashCloseId };
  });

export const Route = createFileRoute("/_app/cash-closes")({
  validateSearch: searchSchema,
  component: CashClosesPage,
});
