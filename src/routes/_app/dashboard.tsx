import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/features/dashboard/page";
import {
  DEFAULT_SALES_PERIOD,
  dashboardMetricsQueryOptions,
  dashboardProductStockAlertsQueryOptions,
  dashboardSalesPeriodQueryOptions,
  dashboardTopProductsQueryOptions,
} from "@/features/dashboard";
import { casheaReceivableSummaryQueryOptions } from "@/features/cashea";
import { useBusinessStore } from "@/features/business";
import { queryClient } from "@/lib/query-client";

export const Route = createFileRoute("/_app/dashboard")({
  loader: () => {
    const businessId = useBusinessStore.getState().activeBusinessId;
    if (!businessId) return;

    const defaultPeriod = DEFAULT_SALES_PERIOD === "custom" ? null : { preset: DEFAULT_SALES_PERIOD };
    void queryClient.prefetchQuery(dashboardMetricsQueryOptions(businessId));
    if (defaultPeriod) {
      void queryClient.prefetchQuery(dashboardSalesPeriodQueryOptions(businessId, defaultPeriod));
      void queryClient.prefetchQuery(dashboardTopProductsQueryOptions(businessId, defaultPeriod, "units"));
    }
    void queryClient.prefetchQuery(dashboardProductStockAlertsQueryOptions(businessId, "low_stock"));
    void queryClient.prefetchQuery(dashboardProductStockAlertsQueryOptions(businessId, "stagnant"));
    void queryClient.prefetchQuery(casheaReceivableSummaryQueryOptions(businessId));
  },
  component: DashboardPage,
});
