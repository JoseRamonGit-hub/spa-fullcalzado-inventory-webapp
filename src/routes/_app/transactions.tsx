import { TransactionsPage } from "@/features/transactions/page";
import {
  salesSummaryQueryOptions,
  transactionsListQueryOptions,
} from "@/features/transactions/hooks/useTransactionQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { calendarDateRangeSearchSchema } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/transactions")({
  validateSearch: calendarDateRangeSearchSchema,
  loaderDeps: ({ search: { from, to } }) => ({ from, to }),
  loader: ({ deps: { from, to } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const range = { from, to };
    void queryClient.prefetchQuery(transactionsListQueryOptions(businessId, range));
    void queryClient.prefetchQuery(salesSummaryQueryOptions(businessId, range));
  },
  component: TransactionsPage,
});
