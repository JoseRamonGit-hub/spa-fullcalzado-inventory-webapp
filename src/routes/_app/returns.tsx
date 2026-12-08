import { ReturnsPage } from "@/features/returns/page";
import { returnsListQueryOptions } from "@/features/returns/hooks/useReturnQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { Constants } from "@/types/supabase";
import { calendarDateRangeSearchFields, resolveCalendarDateRangeSearch } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z
  .object({
    ...calendarDateRangeSearchFields,
    returnId: z.string().optional(),
    type: z.enum(Constants.public.Enums.return_types).optional().catch(undefined),
    closedAt: z.iso.datetime({ offset: true }).optional().catch(undefined),
  })
  .transform(({ from, to, date, returnId, type, closedAt }) => ({
    ...resolveCalendarDateRangeSearch({ from, to, date }),
    returnId,
    type,
    closedAt,
  }));

export const Route = createFileRoute("/_app/returns")({
  validateSearch: searchSchema,
  loaderDeps: ({ search: { from, to, type, closedAt } }) => ({ from, to, type, closedAt }),
  loader: ({ deps: { from, to, type, closedAt } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    void queryClient.prefetchQuery(returnsListQueryOptions(businessId, { from, to, type, closedAt }));
  },
  component: ReturnsPage,
});
