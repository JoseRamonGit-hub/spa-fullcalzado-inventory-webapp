import { CashClosesPage } from "@/features/cash-closes/page";
import { calendarDateRangeSearchFields, resolveCalendarDateRangeSearch } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z
  .object({
    ...calendarDateRangeSearchFields,
    cashCloseId: z.string().min(1).optional().catch(undefined),
  })
  .transform(({ from, to, date, cashCloseId }) => ({
    ...resolveCalendarDateRangeSearch({ from, to, date }),
    cashCloseId,
  }));

export const Route = createFileRoute("/_app/cash-closes")({
  validateSearch: searchSchema,
  component: CashClosesPage,
});
