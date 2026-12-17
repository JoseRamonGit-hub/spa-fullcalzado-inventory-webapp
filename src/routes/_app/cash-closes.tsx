import { CashClosesPage } from "@/features/cash-closes/page";
import {
  cashClosesListQueryOptions,
  cashCloseSummaryQueryOptions,
  unclosedCashCloseDaysQueryOptions,
} from "@/features/cash-closes";
import { casheaCollectionStatusQueryOptions } from "@/features/cashea";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";
import { calendarDateRangeSearchFields, resolveCalendarDateRangeSearch } from "@/utils/date-range-search";
import { getSingleCalendarDate } from "@/utils/formatters";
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
  loaderDeps: ({ search: { from, to } }) => ({ from, to }),
  loader: ({ deps: { from, to } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const range = { from, to };
    const singleDate = getSingleCalendarDate(range);
    void queryClient.prefetchQuery(cashClosesListQueryOptions(businessId, range));
    void queryClient.prefetchQuery(cashCloseSummaryQueryOptions(businessId, singleDate));
    void queryClient.prefetchQuery(unclosedCashCloseDaysQueryOptions(businessId));
    void queryClient.prefetchQuery(casheaCollectionStatusQueryOptions(businessId, range));
  },
  component: CashClosesPage,
});
