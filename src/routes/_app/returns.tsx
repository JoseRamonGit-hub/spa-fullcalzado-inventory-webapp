import { ReturnsPage } from "@/features/returns/page";
import { Constants } from "@/types/supabase";
import { isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const calendarDate = z.string().refine(isCalendarDate).optional().catch(undefined);

const searchSchema = z
  .object({
    from: calendarDate,
    to: calendarDate,
    date: calendarDate,
    returnId: z.string().optional(),
    type: z.enum(Constants.public.Enums.return_types).optional().catch(undefined),
    closedAt: z.iso.datetime({ offset: true }).optional().catch(undefined),
  })
  .transform(({ from, to, date, returnId, type, closedAt }) => {
    const range = normalizeCalendarDateRange({ from: from ?? date, to: to ?? date });
    return { ...range, returnId, type, closedAt };
  });

export const Route = createFileRoute("/_app/returns")({
  validateSearch: searchSchema,
  component: ReturnsPage,
});
