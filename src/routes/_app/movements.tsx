import { MovementsPage } from "@/features/movements/page";
import { movementsListQueryOptions } from "@/features/movements/hooks/useMovementQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { calendarDateRangeSearchSchema } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/movements")({
  validateSearch: calendarDateRangeSearchSchema,
  loaderDeps: ({ search: { from, to } }) => ({ from, to }),
  loader: ({ deps: { from, to } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    void queryClient.prefetchQuery(movementsListQueryOptions(businessId, { from, to }));
  },
  component: MovementsPage,
});
