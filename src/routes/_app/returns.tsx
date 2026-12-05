import { ReturnsPage } from "@/features/returns/page";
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
  component: ReturnsPage,
});
