import { TransactionsPage } from "@/features/transactions/page";
import {
  salesSummaryQueryOptions,
  transactionsListQueryOptions,
} from "@/features/transactions/hooks/useTransactionQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { calendarDateRangeSearchFields, resolveCalendarDateRangeSearch } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z
  .object({ ...calendarDateRangeSearchFields, saleId: z.uuid().optional().catch(undefined) })
  .transform(({ saleId, ...range }) => ({
    ...resolveCalendarDateRangeSearch(range),
    saleId,
  }));

export const Route = createFileRoute("/_app/transactions")({
  validateSearch: searchSchema,
  loaderDeps: ({ search: { from, to, saleId } }) => ({ from, to, saleId }),
  loader: ({ deps: { from, to, saleId } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const range = { from, to };
    void queryClient.prefetchQuery(transactionsListQueryOptions(businessId, saleId ? { ...range, saleId } : range));
    if (!saleId) void queryClient.prefetchQuery(salesSummaryQueryOptions(businessId, range));
  },
  component: TransactionsPage,
});
