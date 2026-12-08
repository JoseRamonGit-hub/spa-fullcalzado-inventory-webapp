import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { cashClosesService } from "@/services/cashClosesService";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import type { CalendarDateRange } from "@/types";
import { formatDateForBackend } from "@/utils/formatters";
import type { CashCloseFigures } from "../cash-close-ledger";

type CashCloseQueryOptions = {
  enabled?: boolean;
};

export const cashCloseKeys = {
  all: ["cash-closes"] as const,
  business: (businessId: string | null) => [...cashCloseKeys.all, businessId] as const,
  lists: (businessId: string | null) => [...cashCloseKeys.business(businessId), "list"] as const,
  list: (businessId: string | null, range?: CalendarDateRange) =>
    [...cashCloseKeys.lists(businessId), { from: range?.from, to: range?.to }] as const,
  summaries: (businessId: string | null) => [...cashCloseKeys.business(businessId), "summary"] as const,
  summary: (businessId: string | null, date?: string) => [...cashCloseKeys.summaries(businessId), { date }] as const,
  unclosed: (businessId: string | null) => [...cashCloseKeys.business(businessId), "unclosed"] as const,
};

export const cashClosesListQueryOptions = (businessId: string | null, range?: CalendarDateRange) =>
  queryOptions({
    queryKey: cashCloseKeys.list(businessId, range),
    queryFn: businessId ? () => cashClosesService.getAll(businessId, range) : skipToken,
  });

export const cashCloseSummaryQueryOptions = (businessId: string | null, date?: string) =>
  queryOptions({
    queryKey: cashCloseKeys.summary(businessId, date),
    queryFn: businessId ? () => cashClosesService.getSummary(businessId, date) : skipToken,
  });

export const unclosedCashCloseDaysQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: cashCloseKeys.unclosed(businessId),
    queryFn: businessId ? () => cashClosesService.getUnclosedDays(businessId) : skipToken,
  });

export function useCashCloses(range?: CalendarDateRange, options?: CashCloseQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...cashClosesListQueryOptions(businessId, range),
    enabled: options?.enabled,
  });
}

export function useCashCloseSummary(date?: string) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...cashCloseSummaryQueryOptions(businessId, date),
    refetchInterval: !date || date === formatDateForBackend(new Date()) ? 30_000 : false,
  });
}

export function useLedgerReturns(date: string, figures: CashCloseFigures, closedAt?: string) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  return useQuery({
    queryKey: [
      ...cashCloseKeys.summaries(businessId),
      "ledger-returns",
      date,
      closedAt,
      figures.returnsCount,
      figures.returnsCredit,
    ],
    queryFn:
      businessId && figures.returnsCount > 0
        ? () => cashClosesService.getLedgerReturns(businessId, date, closedAt)
        : skipToken,
  });
}

/** Siempre todos: el historial filtra por fecha y el panel cuenta los que quedaron tras el último cierre. */
export function useUnclosedCashCloseDays() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(unclosedCashCloseDaysQueryOptions(businessId));
}
