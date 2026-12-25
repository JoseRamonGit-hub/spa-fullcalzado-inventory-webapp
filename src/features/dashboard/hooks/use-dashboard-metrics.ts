import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { useBusinessStore } from "@/features/business";
import { DashboardServiceError, dashboardService } from "@/services/dashboard-service";
import type { DashboardSalesPeriodRequest, DashboardTopProductsRankMode, ProductStockAlertType } from "@/types";

export const dashboardKeys = {
  all: ["dashboard"] as const,
  business: (businessId: string | null) => [...dashboardKeys.all, businessId] as const,
  dailyMetrics: (businessId: string | null) => [...dashboardKeys.business(businessId), "daily-metrics"] as const,
  salesPeriod: (businessId: string | null, request: DashboardSalesPeriodRequest | null) =>
    [...dashboardKeys.business(businessId), "sales-period", request] as const,
  topProducts: (
    businessId: string | null,
    request: DashboardSalesPeriodRequest | null,
    rankBy: DashboardTopProductsRankMode,
  ) => [...dashboardKeys.business(businessId), "top-products", request, rankBy] as const,
  productStockAlerts: (businessId: string | null, type: ProductStockAlertType) =>
    [...dashboardKeys.business(businessId), "product-stock-alerts", type] as const,
};

function retryDashboardQuery(failureCount: number, error: unknown) {
  if (error instanceof DashboardServiceError && (error.kind === "access" || error.kind === "invalid-response")) {
    return false;
  }

  return failureCount < 2;
}

function keepPreviousDataForBusiness(businessId: string | null) {
  const businessPrefix = dashboardKeys.business(businessId);

  return <TData>(previousData: TData | undefined, previousQuery?: { queryKey: readonly unknown[] }) =>
    previousQuery && businessPrefix.every((segment, index) => previousQuery.queryKey[index] === segment)
      ? previousData
      : undefined;
}

export const dashboardMetricsQueryOptions = (businessId: string | null) =>
  queryOptions({
    queryKey: dashboardKeys.dailyMetrics(businessId),
    queryFn: businessId ? ({ signal }) => dashboardService.getDailyMetrics(businessId, signal) : skipToken,
    staleTime: 30_000,
    retry: retryDashboardQuery,
  });

export const dashboardSalesPeriodQueryOptions = (
  businessId: string | null,
  request: DashboardSalesPeriodRequest | null,
) =>
  queryOptions({
    queryKey: dashboardKeys.salesPeriod(businessId, request),
    queryFn:
      businessId && request ? ({ signal }) => dashboardService.getSalesPeriod(businessId, request, signal) : skipToken,
    staleTime: 30_000,
    retry: retryDashboardQuery,
    placeholderData: keepPreviousDataForBusiness(businessId),
  });

export const dashboardTopProductsQueryOptions = (
  businessId: string | null,
  request: DashboardSalesPeriodRequest | null,
  rankBy: DashboardTopProductsRankMode,
) =>
  queryOptions({
    queryKey: dashboardKeys.topProducts(businessId, request, rankBy),
    queryFn:
      businessId && request
        ? ({ signal }) => dashboardService.getTopProducts(businessId, request, rankBy, signal)
        : skipToken,
    staleTime: 30_000,
    retry: retryDashboardQuery,
    placeholderData: keepPreviousDataForBusiness(businessId),
  });

export const dashboardProductStockAlertsQueryOptions = (businessId: string | null, type: ProductStockAlertType) =>
  queryOptions({
    queryKey: dashboardKeys.productStockAlerts(businessId, type),
    queryFn: businessId ? ({ signal }) => dashboardService.getProductStockAlerts(businessId, type, signal) : skipToken,
    staleTime: 30_000,
    retry: retryDashboardQuery,
  });

export function useDashboardMetrics() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(dashboardMetricsQueryOptions(businessId));
}

export function useDashboardSalesPeriod(request: DashboardSalesPeriodRequest | null) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(dashboardSalesPeriodQueryOptions(businessId, request));
}

export function useDashboardTopProducts(
  request: DashboardSalesPeriodRequest | null,
  rankBy: DashboardTopProductsRankMode,
) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(dashboardTopProductsQueryOptions(businessId, request, rankBy));
}

export function useDashboardProductStockAlerts(type: ProductStockAlertType) {
  const businessId = useBusinessStore((state) => state.activeBusinessId);

  return useQuery(dashboardProductStockAlertsQueryOptions(businessId, type));
}
