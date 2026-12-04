import { InventoryPage } from "@/features/inventory/page";
import { isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const calendarDate = z.string().refine(isCalendarDate).optional().catch(undefined);

const searchSchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
    date: calendarDate,
    status: z.enum(["low_stock", "stagnant"]).optional(),
  })
  .transform(({ from, to, date, status }) => {
    const range = status
      ? { from: undefined, to: undefined }
      : normalizeCalendarDateRange({ from: from ?? date, to: to ?? date });
    return { ...range, status };
  });

export const Route = createFileRoute("/_app/inventory")({
  validateSearch: searchSchema,
  component: InventoryPage,
});
