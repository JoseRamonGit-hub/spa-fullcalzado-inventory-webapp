import type { ReactNode } from "react";
import { Info, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { DashboardSalesPeriod, DashboardSalesPeriodPreset } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { formatPeriodRange, formatSignedCurrency, getBillingComparison } from "../sales-period";
import { SalesIntervalChart } from "./sales-interval-chart";

const PERIOD_DESCRIPTION: Record<DashboardSalesPeriodPreset, string> = {
  today: "Referencia: ayer",
  week: "Referencia: los mismos días de la semana anterior",
  month: "Referencia: los mismos días transcurridos del mes anterior",
  custom: "Referencia: el período inmediatamente anterior de igual duración",
};

function formatSignedInteger(value: number) {
  if (value === 0) return "Sin variación";
  return `${value > 0 ? "+" : "−"}${formatInteger(Math.abs(value))}`;
}

type SalesPeriodContentProps = {
  data: DashboardSalesPeriod;
  isRefreshing?: boolean;
  showBucketComparison: boolean;
};

export function SalesPeriodContent({ data, isRefreshing = false, showBucketComparison }: SalesPeriodContentProps) {
  const comparison = getBillingComparison(data.totalUsd, data.previousTotalUsd);
  const hasNoActivityInEitherPeriod = data.totalUsd === 0 && data.previousTotalUsd === 0;

  return (
    <div className="flex flex-col gap-4">
      {isRefreshing ? (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs leading-[1.4]" role="status">
          <RefreshCw className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Actualizando ventas…
        </p>
      ) : null}
      <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <SalesMetric label="Facturado en el período" value={formatCurrencyUSD(data.totalUsd)}>
          <div className="flex flex-wrap items-center gap-2">
            {!hasNoActivityInEitherPeriod ? (
              <Badge
                className="max-w-full"
                title={data.previousTotalUsd === 0 ? "Sin base comparable" : comparison.label}
                variant={
                  data.previousTotalUsd === 0
                    ? "secondary"
                    : comparison.direction === "positive"
                      ? "success"
                      : comparison.direction === "negative"
                        ? "destructive"
                        : "secondary"
                }
              >
                {data.previousTotalUsd === 0 ? "Sin base comparable" : comparison.label}
              </Badge>
            ) : null}
            <MetricComparison
              currentValue={data.totalUsd}
              previousValue={data.previousTotalUsd}
              formatValue={formatCurrencyUSD}
              formatDifference={formatSignedCurrency}
            />
          </div>
        </SalesMetric>
        <SalesMetric label="Operaciones facturadas" value={formatInteger(data.operations)}>
          <MetricComparison
            currentValue={data.operations}
            previousValue={data.previousOperations}
            formatValue={formatInteger}
            formatDifference={formatSignedInteger}
          />
        </SalesMetric>
        <SalesMetric label="Ticket promedio" value={formatCurrencyUSD(data.averageTicketUsd)}>
          <p className="text-muted-foreground text-xs leading-[1.4]">
            Período anterior: {formatCurrencyUSD(data.previousAverageTicketUsd ?? 0)}
          </p>
        </SalesMetric>
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground max-w-[65ch] text-xs leading-[1.4] font-semibold">
          {PERIOD_DESCRIPTION[data.preset]}
        </p>
        <dl className="flex flex-col gap-1.5 text-xs leading-[1.4] sm:flex-row sm:flex-wrap sm:gap-x-8">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <dt className="text-muted-foreground font-medium">Período actual</dt>
            <dd className="text-foreground whitespace-nowrap tabular-nums">
              {formatPeriodRange(data.currentStart, data.currentEnd)}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <dt className="text-muted-foreground font-medium">Período anterior</dt>
            <dd className="text-foreground whitespace-nowrap tabular-nums">
              {formatPeriodRange(data.comparisonStart, data.comparisonEnd)}
            </dd>
          </div>
        </dl>
      </div>

      {hasNoActivityInEitherPeriod ? (
        <Empty className="border py-6 md:py-6">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-medium tracking-normal">
              No hubo ventas en ninguno de los dos períodos
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : data.preset !== "today" ? (
        <SalesIntervalChart data={data} showBucketComparison={showBucketComparison} />
      ) : null}
    </div>
  );
}

function MetricComparison({
  currentValue,
  previousValue,
  formatValue,
  formatDifference,
}: {
  currentValue: number;
  previousValue: number;
  formatValue: (value: number) => string;
  formatDifference: (value: number) => string;
}) {
  const differenceValue = currentValue - previousValue;
  const difference = formatDifference(differenceValue);

  return (
    <div className="text-muted-foreground flex min-w-0 items-center gap-0.5 text-xs leading-[1.4]">
      <span>Período anterior: {formatValue(previousValue)}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="shrink-0"
            aria-label="Ver diferencia frente al período anterior"
          >
            <Info aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4} className="max-w-64 leading-relaxed">
          <span className="text-background/70">Diferencia: </span>
          <span
            className={cn(
              "font-semibold tabular-nums",
              differenceValue > 0
                ? "text-tooltip-success"
                : differenceValue < 0
                  ? "text-tooltip-destructive"
                  : "text-background",
            )}
          >
            {difference}
          </span>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function SalesMetric({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 px-0 py-3 first:pt-0 last:pb-0 sm:px-4 sm:py-0 sm:first:pl-0 sm:last:pr-0">
      <p className="operational-label text-muted-foreground">{label}</p>
      <p
        className="font-heading min-w-0 text-2xl leading-none font-bold tracking-tight [overflow-wrap:anywhere] tabular-nums"
        title={value}
      >
        {value}
      </p>
      {children}
    </div>
  );
}

export function SalesPeriodSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-label="Cargando ventas por período">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-40 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-52 w-full" />
    </div>
  );
}
