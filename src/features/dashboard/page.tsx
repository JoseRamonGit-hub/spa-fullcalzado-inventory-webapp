import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Package, ReceiptText, RefreshCw, TriangleAlert } from "lucide-react";
import { CashStack } from "@/components/icons/cash-stack";
import { stockAlertCriteria } from "@/features/inventory";
import { PackageLow } from "@/components/icons/package-low";
import { Button } from "@/components/ui/button";
import { BusinessModuleTitle } from "@/features/business";
import { DashboardMetricCard, DashboardMetricCardSkeleton } from "./components/dashboard-metric-card";
import { SalesPeriodSection } from "./components/sales-period-section";
import { CasheaReceivableCard } from "./components/cashea-receivable-card";
import { ProductStockAlertsSection } from "./components/product-stock-alerts-section";
import { useDashboardMetrics } from "./hooks/use-dashboard-metrics";
import { DEFAULT_SALES_PERIOD, type DashboardSalesPeriodSelection } from "./sales-period";
import { formatCurrencyUSD, formatDateTime, formatInteger } from "@/utils/formatters";

function DashboardCurrentDateTime() {
  const [currentDateTime, setCurrentDateTime] = useState(() => new Date());

  useEffect(() => {
    const intervalId = window.setInterval(() => setCurrentDateTime(new Date()), 60_000);

    return () => window.clearInterval(intervalId);
  }, []);

  return (
    <time
      dateTime={currentDateTime.toISOString()}
      className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase"
      aria-label="Fecha y hora actual en Caracas"
    >
      {formatDateTime(currentDateTime)}
    </time>
  );
}

function formatUnitsSold(unitsSold: number) {
  return `${unitsSold} ${unitsSold === 1 ? "unidad vendida" : "unidades vendidas"}`;
}

export function DashboardPage() {
  const navigate = useNavigate({ from: "/dashboard" });
  const metricsQuery = useDashboardMetrics();
  const [salesPeriod, setSalesPeriod] = useState<DashboardSalesPeriodSelection>({
    preset: DEFAULT_SALES_PERIOD,
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="topbar-height bg-background flex shrink-0 items-center justify-between gap-2 border-b px-3 md:px-4">
        <BusinessModuleTitle title="Dashboard" />
        <DashboardCurrentDateTime />
      </header>

      <div className="flex-1 overflow-y-auto p-3 md:p-4">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
          <h2 className="font-heading text-base font-semibold">Indicadores de hoy</h2>

          <div
            className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 xl:grid-cols-4"
            aria-busy={metricsQuery.isPending}
          >
            {metricsQuery.isPending ? (
              Array.from({ length: 4 }).map((_, index) => <DashboardMetricCardSkeleton key={index} />)
            ) : metricsQuery.isError ? (
              <div className="col-span-full flex min-h-48 flex-col items-center justify-center gap-3 rounded-xl border p-6 text-center">
                <div className="bg-destructive/10 text-destructive flex size-10 items-center justify-center rounded-lg">
                  <TriangleAlert className="size-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-semibold">No se pudieron cargar los indicadores.</p>
                  <p className="text-muted-foreground text-xs">Verifica la conexión e inténtalo de nuevo.</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => metricsQuery.refetch()}>
                  <RefreshCw data-icon="inline-start" />
                  Reintentar
                </Button>
              </div>
            ) : (
              <>
                <DashboardMetricCard
                  title="Total producido"
                  value={formatCurrencyUSD(metricsQuery.data.total_produced_usd)}
                  description={`Facturado ${formatCurrencyUSD(metricsQuery.data.total_billed_usd)}`}
                  icon={CashStack}
                  emphasis="primary"
                />
                <DashboardMetricCard
                  title="Operaciones facturadas"
                  value={String(metricsQuery.data.billed_operations)}
                  description={formatUnitsSold(metricsQuery.data.units_sold)}
                  icon={ReceiptText}
                />
                <DashboardMetricCard
                  title="Stock disponible"
                  value={`${formatInteger(metricsQuery.data.stock_units)} unidades`}
                  description={`${metricsQuery.data.products_in_stock} productos con stock`}
                  icon={Package}
                />
                <DashboardMetricCard
                  title="Stock bajo"
                  description={stockAlertCriteria.low_stock.definition}
                  value={String(metricsQuery.data.low_stock_products)}
                  icon={PackageLow}
                  emphasis={metricsQuery.data.low_stock_products > 0 ? "warning" : undefined}
                  actionLabel={metricsQuery.data.low_stock_products > 0 ? "Revisar stock bajo" : undefined}
                  onAction={() => navigate({ to: "/inventory", search: { status: "low_stock" } })}
                />
              </>
            )}
            <CasheaReceivableCard />
          </div>

          <ProductStockAlertsSection />
          <SalesPeriodSection selection={salesPeriod} onSelectionChange={setSalesPeriod} />
        </div>
      </div>
    </section>
  );
}
