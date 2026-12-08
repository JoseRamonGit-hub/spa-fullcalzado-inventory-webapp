import { InventoryPage } from "@/features/inventory/page";
import { productsListQueryOptions } from "@/features/inventory/hooks/useProductQueries";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { queryClient } from "@/lib/queryClient";
import { calendarDateRangeSearchFields, resolveCalendarDateRangeSearch } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const searchSchema = z
  .object({
    ...calendarDateRangeSearchFields,
    status: z.enum(["low_stock", "stagnant"]).optional(),
  })
  .transform(({ from, to, date, status }) => ({
    ...(status ? { from: undefined, to: undefined } : resolveCalendarDateRangeSearch({ from, to, date })),
    status,
  }));

export const Route = createFileRoute("/_app/inventory")({
  validateSearch: searchSchema,
  loaderDeps: ({ search: { from, to, status } }) => ({ from, to, status }),
  loader: ({ deps: { from, to, status } }) => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const effectiveRange = status ? {} : { from, to };
    void queryClient.prefetchQuery(productsListQueryOptions(businessId, effectiveRange, status));
  },
  component: InventoryPage,
});
