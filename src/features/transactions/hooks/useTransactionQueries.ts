import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { transactionsService, type TransactionsFilter } from "@/services/transactionsService";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import type { CalendarDateRange } from "@/types";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";

type TransactionQueryOptions = {
  enabled?: boolean;
};

function shouldPollTransactionsRange(range?: CalendarDateRange) {
  const { from, to } = normalizeCalendarDateRange(range);
  if (!from && !to) return true;
  const today = formatDateForBackend(new Date());
  return (!from || from <= today) && (!to || to >= today);
}

export const transactionKeys = {
  all: ["transactions"] as const,
  business: (businessId: string | null) => [...transactionKeys.all, businessId] as const,
  lists: (businessId: string | null) => [...transactionKeys.business(businessId), "list"] as const,
  list: (businessId: string | null, filter?: TransactionsFilter) =>
    [...transactionKeys.lists(businessId), { from: filter?.from, to: filter?.to, saleId: filter?.saleId }] as const,
  summaries: (businessId: string | null) => [...transactionKeys.business(businessId), "summary"] as const,
  summary: (businessId: string | null, range?: CalendarDateRange) =>
    [...transactionKeys.summaries(businessId), { from: range?.from, to: range?.to }] as const,
  saleLines: (businessId: string | null, saleId: string) =>
    [...transactionKeys.business(businessId), "sale-lines", saleId] as const,
};

export const transactionsListQueryOptions = (businessId: string | null, filter?: TransactionsFilter) =>
  queryOptions({
    queryKey: transactionKeys.list(businessId, filter),
    queryFn: businessId ? () => transactionsService.getAll(businessId, filter) : skipToken,
  });

export const salesSummaryQueryOptions = (businessId: string | null, range?: CalendarDateRange) =>
  queryOptions({
    queryKey: transactionKeys.summary(businessId, range),
    queryFn: businessId ? () => transactionsService.getSummary(businessId, range) : skipToken,
  });

export function useSaleLines(saleId: string, options?: TransactionQueryOptions & { businessId?: string }) {
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const businessId = options?.businessId ?? activeBusinessId;

  return useQuery({
    queryKey: transactionKeys.saleLines(businessId, saleId),
    queryFn: businessId ? ({ signal }) => transactionsService.getSaleLines(businessId, saleId, signal) : skipToken,
    enabled: options?.enabled,
  });
}

export function useTransactions(filter?: TransactionsFilter, options?: TransactionQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...transactionsListQueryOptions(businessId, filter),
    enabled: options?.enabled,
    refetchInterval: !filter?.saleId && shouldPollTransactionsRange(filter) ? 30_000 : false,
  });
}

export function useSalesSummary(range?: CalendarDateRange, options?: TransactionQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...salesSummaryQueryOptions(businessId, range),
    enabled: options?.enabled,
    refetchInterval: shouldPollTransactionsRange(range) ? 30_000 : false,
  });
}
