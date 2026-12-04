import { skipToken, useQuery } from "@tanstack/react-query";
import { transactionsService } from "@/services/transactionsService";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import type { CalendarDateRange } from "@/types";

type TransactionQueryOptions = {
  enabled?: boolean;
};

export const transactionKeys = {
  all: ["transactions"] as const,
  business: (businessId: string | null) => [...transactionKeys.all, businessId] as const,
  lists: (businessId: string | null) => [...transactionKeys.business(businessId), "list"] as const,
  list: (businessId: string | null, range?: CalendarDateRange) =>
    [...transactionKeys.lists(businessId), { from: range?.from, to: range?.to }] as const,
  today: (businessId: string | null) => [...transactionKeys.business(businessId), "today"] as const,
  saleLines: (businessId: string | null, saleId: string) =>
    [...transactionKeys.business(businessId), "sale-lines", saleId] as const,
};

export function useSaleLines(saleId: string, options?: TransactionQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: transactionKeys.saleLines(businessId, saleId),
    queryFn: businessId ? ({ signal }) => transactionsService.getSaleLines(businessId, saleId, signal) : skipToken,
    enabled: options?.enabled,
  });
}

export function useTransactions(range?: CalendarDateRange, options?: TransactionQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: transactionKeys.list(businessId, range),
    queryFn: businessId ? () => transactionsService.getAll(businessId, range) : skipToken,
    enabled: options?.enabled,
  });
}

export function useTodayTransactions(options?: TransactionQueryOptions) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: transactionKeys.today(businessId),
    queryFn: businessId ? () => transactionsService.getToday(businessId) : skipToken,
    enabled: options?.enabled,
    refetchInterval: 30_000,
  });
}
