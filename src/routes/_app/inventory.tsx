import { InventoryPage } from "@/features/inventory/page";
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
  component: InventoryPage,
});
