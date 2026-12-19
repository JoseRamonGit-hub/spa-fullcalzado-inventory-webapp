import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { useExchangeRate } from "@/features/exchange-rates";
import { cn } from "@/lib/utils";
import type { ProductDetail } from "@/types";
import {
  formatCalendarDateString,
  formatCurrencyUSD,
  formatCurrencyVES,
  formatDateTime,
  formatTime,
} from "@/utils/formatters";
import {
  formatRelativeDays,
  getCalendarDaysSince,
  getStockLevel,
  type StockLevel,
  type StockPoint,
} from "../product-detail-presentation";
import { ProductStockChart } from "./product-stock-chart";

const metricsGridClassName = "mt-4 grid grid-cols-[auto_1fr_1fr] gap-y-4 @sm:grid-cols-3";
const metricsWithChartClassName =
  "@3xl:grid-cols-[minmax(7rem,1fr)_minmax(9rem,1.2fr)_minmax(11rem,1.5fr)_minmax(18rem,3.5fr)]";

const metricClassName =
  "flex min-w-0 flex-col gap-1 border-l px-3 first:border-l-0 first:pl-0 last:pr-0 @3xl:px-5 @3xl:py-2 @3xl:last:pr-5";
const chartClassName = "col-span-3 min-w-0 @3xl:col-span-1 @3xl:border-l @3xl:pl-5";

const stockAlerts = {
  out: { label: "Agotado", className: "text-destructive", variant: "destructive" },
  low: { label: "Stock bajo", className: "text-warning-foreground dark:text-warning", variant: "warning" },
  ok: null,
} as const satisfies Record<StockLevel, unknown>;

type MetricProps = {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  valueClassName?: string;
};

function Metric({ label, value, hint, valueClassName }: MetricProps) {
  return (
    <div className={metricClassName}>
      <dt className="operational-label text-muted-foreground">{label}</dt>
      <dd className={cn("text-foreground text-base leading-6 font-semibold", valueClassName)}>{value}</dd>
      {hint ? <dd className="text-muted-foreground min-h-4 text-[11px] text-balance @3xl:text-xs">{hint}</dd> : null}
    </div>
  );
}

type ProductSummaryProps = {
  detail: ProductDetail;
  exchangeRate: ReturnType<typeof useExchangeRate>;
  stockPoints: StockPoint[] | null;
  isHistoryLoading: boolean;
  actions: React.ReactNode;
};

export function ProductSummary({ detail, exchangeRate, stockPoints, isHistoryLoading, actions }: ProductSummaryProps) {
  const { product, lastSale, stagnantSince } = detail;
  const stockAlert = stockAlerts[getStockLevel(product.stock, product.active)];
  const daysSinceSale = lastSale ? getCalendarDaysSince(lastSale.created_at) : null;

  return (
    <section className="@container shrink-0 border-b p-4" aria-label="Resumen del producto">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className="font-heading text-foreground text-lg leading-tight font-semibold tracking-tight wrap-anywhere @xl:text-xl">
            {product.description}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="product-code wrap-anywhere uppercase">{product.code}</span>
            <span className="text-border" aria-hidden="true">
              |
            </span>
            {product.active ? (
              <span className="text-muted-foreground inline-flex items-center gap-1.5">
                <span className="bg-success size-1.5 rounded-full" aria-hidden="true" />
                Activo
              </span>
            ) : (
              <Badge variant="destructive">Inactivo</Badge>
            )}
          </div>
        </div>
        {actions}
      </div>

      <div className={cn(metricsGridClassName, stockPoints && metricsWithChartClassName)}>
        <dl className="contents">
          <Metric
            label="Stock actual"
            value={product.stock}
            valueClassName={cn("tabular-value", stockAlert?.className)}
            hint={stockAlert && <Badge variant={stockAlert.variant}>{stockAlert.label}</Badge>}
          />

          <Metric
            label="Precio"
            value={<span className="tabular-value">{formatCurrencyUSD(product.price_usd)}</span>}
            hint={
              exchangeRate.data ? (
                <span className="tabular-value">{formatCurrencyVES(product.price_usd * exchangeRate.data.rate)}</span>
              ) : exchangeRate.isPending ? (
                "Consultando tasa…"
              ) : exchangeRate.isError ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="text-warning-foreground dark:text-warning h-auto px-0 text-xs"
                  disabled={exchangeRate.isFetching}
                  onClick={() => void exchangeRate.refetch()}
                >
                  <RotateCcw className={exchangeRate.isFetching ? "animate-spin" : undefined} aria-hidden="true" />
                  {exchangeRate.isFetching ? "Reintentando…" : "Reintentar tasa"}
                </Button>
              ) : (
                <span className="text-warning-foreground dark:text-warning">Tasa no disponible</span>
              )
            }
          />

          <Metric
            label="Última venta"
            value={lastSale && daysSinceSale !== null ? formatRelativeDays(daysSinceSale) : "Sin ventas"}
            valueClassName={cn("text-sm leading-6 font-medium", !lastSale && "text-muted-foreground")}
            hint={
              lastSale
                ? daysSinceSale === 0
                  ? formatTime(lastSale.created_at)
                  : formatDateTime(lastSale.created_at)
                : stagnantSince
                  ? `En stock desde ${formatCalendarDateString(stagnantSince)}`
                  : null
            }
          />
        </dl>
        {stockPoints ? (
          <div className={chartClassName}>
            <ProductStockChart points={stockPoints} isLoading={isHistoryLoading} />
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function ProductSummarySkeleton() {
  return (
    <section className="@container shrink-0 border-b p-4" role="status" aria-label="Cargando detalle del producto">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-64 max-w-full" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className={cn(metricsGridClassName, metricsWithChartClassName)}>
        {[0, 1, 2].map((index) => (
          <div key={index} className={metricClassName}>
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
        <div className={chartClassName}>
          <Skeleton className="mb-1 h-4 w-28" />
          <Skeleton className="h-[72px] w-full" />
        </div>
      </div>
    </section>
  );
}
