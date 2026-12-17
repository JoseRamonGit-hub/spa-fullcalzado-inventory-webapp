import { CasheaPage } from "@/features/cashea/page";
import {
  casheaStatusFilters,
  resolveCasheaOrdersFilter,
  casheaOrderCountsQueryOptions,
  casheaOrdersQueryOptions,
  casheaReceivableSummaryQueryOptions,
} from "@/features/cashea";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";
import { isCalendarDate } from "@/utils/formatters";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const calendarDate = z.string().refine(isCalendarDate).optional().catch(undefined);

const searchSchema = z.object({
  orderId: z.uuid().optional().catch(undefined),
  onlyOrder: z.literal(true).optional().catch(undefined),
  sheet: z.literal("closed").optional().catch(undefined),
  status: z.enum(casheaStatusFilters).optional().catch(undefined),
  from: calendarDate,
  to: calendarDate,
  cashClose: z
    .union([z.literal("day"), z.iso.datetime({ offset: true })])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_app/receivables/cashea")({
  validateSearch: searchSchema,
  loaderDeps: ({ search: { status, from, to, orderId, onlyOrder, cashClose } }) => ({
    status,
    from,
    to,
    orderId,
    onlyOrder,
    cashClose,
  }),
  loader: ({ deps }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId || (deps.orderId && deps.onlyOrder) || deps.cashClose) return;

    const filter = resolveCasheaOrdersFilter(deps);
    const range = { from: deps.from, to: deps.to };
    void queryClient.prefetchQuery(casheaOrdersQueryOptions(businessId, filter));
    void queryClient.prefetchQuery(casheaOrderCountsQueryOptions(businessId, range));
    void queryClient.prefetchQuery(
      casheaReceivableSummaryQueryOptions(businessId, { from: filter.from, to: filter.to }),
    );
  },
  component: CasheaPage,
});
