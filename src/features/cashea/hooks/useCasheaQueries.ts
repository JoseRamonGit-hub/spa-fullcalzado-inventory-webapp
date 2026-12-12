import { queryOptions, skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { casheaService } from "@/services/casheaService";
import { returnsService } from "@/services/returnsService";
import type { CalendarDateRange, CasheaOrder, CasheaOrdersFilter, CasheaReconciliationOrdersFilter } from "@/types";
import { formatDateForBackend, normalizeCalendarDateRange } from "@/utils/formatters";
import type { CasheaStatusFilter } from "../cashea-constants";
import { resolveCasheaOrderCountFilters } from "../cashea-filters";

export const casheaKeys = {
  all: ["cashea"] as const,
  business: (businessId: string | null) => [...casheaKeys.all, businessId] as const,
  orders: (businessId: string | null) => [...casheaKeys.business(businessId), "orders"] as const,
  orderList: (businessId: string | null, filter: CasheaOrdersFilter) =>
    [...casheaKeys.orders(businessId), filter] as const,
  orderDetail: (businessId: string | null, orderId?: string) =>
    [...casheaKeys.orders(businessId), "detail", orderId] as const,
  cashCloseOrders: (businessId: string | null, date?: string, closedAt?: string) =>
    [...casheaKeys.orders(businessId), "cash-close", { date, closedAt }] as const,
  reconciliationOrders: (businessId: string | null, filter: CasheaReconciliationOrdersFilter | null) =>
    [...casheaKeys.orders(businessId), "reconciliation", filter] as const,
  orderCounts: (businessId: string | null, filters: Record<CasheaStatusFilter, CasheaOrdersFilter>) =>
    [...casheaKeys.orders(businessId), "counts", filters] as const,
  collectionStatus: (businessId: string | null, range?: CalendarDateRange) => {
    const { from, to } = normalizeCalendarDateRange(range);
    return [...casheaKeys.business(businessId), "collection-status", { from, to }] as const;
  },
  receivableSummary: (businessId: string | null, range?: CalendarDateRange) => {
    const { from, to } = normalizeCalendarDateRange(range);
    return [...casheaKeys.business(businessId), "receivable-summary", { from, to }] as const;
  },
  saleTotal: (businessId: string | null, saleId: string) =>
    [...casheaKeys.business(businessId), "sale-total", saleId] as const,
  saleReturns: (businessId: string | null, saleId: string) =>
    [...casheaKeys.business(businessId), "sale-returns", saleId] as const,
  deposit: (businessId: string | null, depositId: string) =>
    [...casheaKeys.business(businessId), "deposit", depositId] as const,
  settings: (businessId: string | null) => [...casheaKeys.business(businessId), "settings"] as const,
};

export const casheaOrdersQueryOptions = (businessId: string | null, filter: CasheaOrdersFilter) =>
  queryOptions({
    queryKey: casheaKeys.orderList(businessId, filter),
    queryFn: businessId ? ({ signal }) => casheaService.getOrders(businessId, filter, signal) : skipToken,
  });

export const casheaOrderCountsQueryOptions = (businessId: string | null, range: CalendarDateRange) => {
  const filters = resolveCasheaOrderCountFilters(range);
  return queryOptions({
    queryKey: casheaKeys.orderCounts(businessId, filters),
    queryFn: businessId ? ({ signal }) => casheaService.getOrderCounts(businessId, filters, signal) : skipToken,
  });
};

export const casheaCollectionStatusQueryOptions = (businessId: string | null, range?: CalendarDateRange) => {
  const normalized = normalizeCalendarDateRange(range);
  return queryOptions({
    queryKey: casheaKeys.collectionStatus(businessId, normalized),
    queryFn: businessId ? ({ signal }) => casheaService.getCollectionStatus(businessId, normalized, signal) : skipToken,
  });
};

export const casheaReceivableSummaryQueryOptions = (businessId: string | null, range?: CalendarDateRange) => {
  const normalized = normalizeCalendarDateRange(range);
  return queryOptions({
    queryKey: casheaKeys.receivableSummary(businessId, normalized),
    queryFn: businessId
      ? ({ signal }) => casheaService.getReceivableSummary(businessId, normalized, signal)
      : skipToken,
    staleTime: 30_000,
  });
};

export const casheaSettingsQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: casheaKeys.settings(businessId),
    queryFn: businessId ? ({ signal }) => casheaService.getSettings(businessId, signal) : skipToken,
    staleTime: 5 * 60_000,
  });

export function useCasheaOrder(orderId?: string, listOrder?: CasheaOrder) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: casheaKeys.orderDetail(businessId, orderId),
    queryFn: businessId && orderId ? ({ signal }) => casheaService.getOrder(businessId, orderId, signal) : skipToken,
    placeholderData: listOrder,
  });
}

export function useCasheaOrders(filter: CasheaOrdersFilter, enabled = true) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...casheaOrdersQueryOptions(businessId, filter),
    enabled,
  });
}

export function useCasheaOrdersForCashClose(date?: string, closedAt?: string) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: casheaKeys.cashCloseOrders(businessId, date, closedAt),
    queryFn:
      businessId && date
        ? ({ signal }) => casheaService.getOrdersForCashClose(businessId, date, closedAt, signal)
        : skipToken,
    refetchInterval: !closedAt && date === formatDateForBackend(new Date()) ? 30_000 : false,
  });
}

export function useCasheaOrderCounts(range: CalendarDateRange, enabled = true) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...casheaOrderCountsQueryOptions(businessId, range),
    enabled,
  });
}

export function useCasheaCollectionStatus(range?: CalendarDateRange) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(casheaCollectionStatusQueryOptions(businessId, range));
}

export function useCasheaReceivableSummary(range?: CalendarDateRange, enabled = true) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    ...casheaReceivableSummaryQueryOptions(businessId, range),
    enabled,
  });
}

export function useCasheaReconciliationOrders(
  businessIds: readonly string[],
  filter: CasheaReconciliationOrdersFilter | null,
  enabled = true,
) {
  return useQueries({
    queries: businessIds.map((businessId) => ({
      queryKey: casheaKeys.reconciliationOrders(businessId, filter),
      queryFn:
        enabled && filter
          ? ({ signal }: { signal: AbortSignal }) =>
              casheaService.getOrdersForReconciliation(businessId, filter, signal)
          : skipToken,
    })),
  });
}

export function useCasheaSaleTotal(saleId: string, enabled = true, targetBusinessId?: string) {
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);
  const businessId = targetBusinessId ?? activeBusinessId;

  return useQuery({
    queryKey: casheaKeys.saleTotal(businessId, saleId),
    queryFn:
      businessId && enabled ? ({ signal }) => casheaService.getSaleTotalUsd(businessId, saleId, signal) : skipToken,
  });
}

export function useCasheaSaleReturns(saleId: string, enabled = true) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: casheaKeys.saleReturns(businessId, saleId),
    queryFn:
      businessId && enabled ? ({ signal }) => returnsService.getByOriginSale(businessId, saleId, signal) : skipToken,
  });
}

export function useCasheaDeposit(depositId: string, enabled = true) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery({
    queryKey: casheaKeys.deposit(businessId, depositId),
    queryFn:
      businessId && enabled ? ({ signal }) => casheaService.getDeposit(businessId, depositId, signal) : skipToken,
  });
}

export function useCasheaSettings() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(casheaSettingsQueryOptions(businessId));
}
