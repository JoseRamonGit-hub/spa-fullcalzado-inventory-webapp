import type { Database } from "./supabase";

type DashboardDailyMetricsRow = Database["public"]["Functions"]["get_dashboard_daily_metrics"]["Returns"][number];

export type DashboardDailyMetrics = Omit<
  DashboardDailyMetricsRow,
  "exchange_rate" | "exchange_rate_source" | "exchange_rate_updated_at"
> & {
  exchange_rate: number | null;
  exchange_rate_source: DashboardDailyMetricsRow["exchange_rate_source"] | null;
  exchange_rate_updated_at: string | null;
};

export type DashboardSalesPeriodPreset = "today" | "week" | "month" | "custom";

export type DashboardSalesPeriodRequest =
  | { preset: Exclude<DashboardSalesPeriodPreset, "custom"> }
  | { preset: "custom"; startDate: string; endDate: string };

export type DashboardSalesPeriodBucket = {
  index: number;
  label: string;
  startDate: string;
  endDate: string;
  isAvailable: boolean;
  totalUsd: number;
  comparisonStartDate: string;
  comparisonEndDate: string;
  comparisonTotalUsd: number;
};

export type DashboardSalesPeriod = {
  preset: DashboardSalesPeriodPreset;
  currentStart: string;
  currentEnd: string;
  comparisonStart: string;
  comparisonEnd: string;
  totalUsd: number;
  previousTotalUsd: number;
  operations: number;
  previousOperations: number;
  averageTicketUsd: number;
  previousAverageTicketUsd: number;
  buckets: DashboardSalesPeriodBucket[];
};

export type DashboardTopProductsRankMode = "units" | "gross_usd";

export type DashboardTopProduct = {
  rank: number;
  productId: string;
  code: string;
  description: string;
  units: number;
  grossUsd: number;
  participationPercentage: number;
};

export type ProductStockAlertType = "low_stock" | "stagnant";

export type DashboardProductStockAlert = {
  type: ProductStockAlertType;
  rank: number;
  productId: string;
  code: string;
  description: string;
  stock: number;
  active: boolean;
  stagnantSince: string | null;
  stagnantDays: number | null;
};
