import { MovementsPage } from "@/features/movements/page";
import { calendarDateRangeSearchSchema } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/movements")({
  validateSearch: calendarDateRangeSearchSchema,
  component: MovementsPage,
});
