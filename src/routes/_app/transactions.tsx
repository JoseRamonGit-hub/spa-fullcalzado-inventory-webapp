import { TransactionsPage } from "@/features/transactions/page";
import { calendarDateRangeSearchSchema } from "@/utils/date-range-search";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/transactions")({
  validateSearch: calendarDateRangeSearchSchema,
  component: TransactionsPage,
});
