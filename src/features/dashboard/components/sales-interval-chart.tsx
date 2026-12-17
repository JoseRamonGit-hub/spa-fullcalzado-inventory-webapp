import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { DashboardSalesPeriod } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { formatPeriodRange, formatSignedCurrency } from "../sales-period";

function getBucketComparison(currentValue: number, previousValue: number) {
  if (previousValue === 0 && currentValue > 0) {
    return {
      label: "Sin base comparable",
      accessibleLabel: "sin base comparable",
      className: "text-background/70",
    };
  }

  if (currentValue === previousValue) {
    return {
      label: "Sin variación",
      accessibleLabel: "sin variación",
      className: "text-background/70",
    };
  }

  const difference = currentValue - previousValue;
  const label = formatSignedCurrency(difference);
  return {
    label,
    accessibleLabel: `diferencia ${label}`,
    className: difference > 0 ? "text-tooltip-success" : "text-tooltip-destructive",
  };
}

type SalesIntervalChartProps = {
  data: DashboardSalesPeriod;
  showBucketComparison: boolean;
};

export function SalesIntervalChart({ data, showBucketComparison }: SalesIntervalChartProps) {
  const maxTotalUsd = Math.max(
    0,
    ...data.buckets
      .filter((bucket) => bucket.isAvailable)
      .flatMap((bucket) =>
        showBucketComparison ? [bucket.totalUsd, bucket.comparisonTotalUsd ?? 0] : [bucket.totalUsd],
      ),
  );
  const isCustom = data.preset === "custom";
  const seriesKey = `${data.preset}-${data.currentStart}-${data.currentEnd}`;

  return (
    <div className="flex flex-col gap-3">
      {showBucketComparison ? (
        <div
          className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-[1.4] font-medium"
          aria-label="Leyenda"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-primary size-2.5 rounded-sm" aria-hidden="true" /> Período actual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-muted-foreground/35 size-2.5 rounded-sm" aria-hidden="true" /> Período anterior
          </span>
        </div>
      ) : null}
      <div
        role="region"
        aria-label="Ventas brutas por intervalo"
        tabIndex={0}
        className="custom-scrollbar focus-visible:ring-ring w-full overflow-x-auto rounded-sm pb-1 focus-visible:ring-2 focus-visible:outline-none"
      >
        <ul
          key={seriesKey}
          data-series={seriesKey}
          className={cn(
            "grid min-w-full gap-1",
            data.preset === "week"
              ? "min-w-[584px] grid-cols-[repeat(7,minmax(80px,1fr))] md:min-w-[420px] md:grid-cols-7"
              : data.preset === "month"
                ? data.buckets.length === 4
                  ? "grid-cols-4"
                  : "grid-cols-5"
                : undefined,
          )}
          style={
            isCustom
              ? {
                  gridTemplateColumns: `repeat(${data.buckets.length}, minmax(72px, 1fr))`,
                  minWidth: Math.max(480, data.buckets.length * 72),
                }
              : undefined
          }
        >
          {data.buckets.map((bucket, bucketPosition) => {
            const currentLabel = bucket.isAvailable ? formatCurrencyUSD(bucket.totalUsd) : "Fecha futura";
            const currentLabelTitle = bucket.isAvailable ? currentLabel : "Aún no disponible: fecha futura";
            const previousTotalUsd = bucket.comparisonTotalUsd ?? 0;
            const currentBarHeight =
              bucket.isAvailable && bucket.totalUsd > 0 && maxTotalUsd > 0
                ? `${Math.max(4, (bucket.totalUsd / maxTotalUsd) * 100)}%`
                : "0";
            const previousBarHeight =
              bucket.isAvailable && previousTotalUsd > 0 && maxTotalUsd > 0
                ? `${Math.max(4, (previousTotalUsd / maxTotalUsd) * 100)}%`
                : "0";
            const barDelayMs = Math.round((bucketPosition / Math.max(1, data.buckets.length - 1)) * 180);
            const beginsFutureRange =
              !bucket.isAvailable && (bucketPosition === 0 || data.buckets[bucketPosition - 1]?.isAvailable);
            const bucketComparison = getBucketComparison(bucket.totalUsd, previousTotalUsd);
            const accessibleLabel = bucket.isAvailable
              ? showBucketComparison
                ? `${bucket.label}: actual ${formatCurrencyUSD(bucket.totalUsd)}, anterior ${formatCurrencyUSD(previousTotalUsd)}, ${bucketComparison.accessibleLabel}`
                : `${bucket.label}: ventas ${formatCurrencyUSD(bucket.totalUsd)} del ${formatPeriodRange(bucket.startDate, bucket.endDate)}`
              : `${bucket.label}: aún no disponible porque es una fecha futura`;

            return (
              <li
                key={bucket.index}
                data-availability={bucket.isAvailable ? "available" : "future"}
                className={cn(
                  "grid min-w-0 grid-rows-[8rem_auto_auto] gap-1 rounded-sm px-1 text-center",
                  beginsFutureRange && "border-border/60 border-l border-dashed",
                )}
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <div
                      tabIndex={0}
                      aria-label={accessibleLabel}
                      className={cn(
                        "focus-visible:ring-ring h-full rounded-sm outline-none focus-visible:ring-2",
                        !bucket.isAvailable && "text-muted-foreground",
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-full min-h-0 items-end justify-center gap-1 border-b px-1",
                          bucket.isAvailable ? "border-border/60" : "border-border/35",
                        )}
                        aria-hidden="true"
                      >
                        {bucket.isAvailable ? (
                          <>
                            {showBucketComparison ? (
                              previousTotalUsd > 0 ? (
                                <div
                                  data-slot="sales-interval-bar"
                                  data-series-kind="previous"
                                  className="dashboard-chart-bar bg-muted-foreground/35 w-[38%] max-w-6 rounded-t-sm"
                                  style={{ height: previousBarHeight, animationDelay: `${barDelayMs}ms` }}
                                />
                              ) : (
                                <span
                                  data-slot="sales-interval-zero-marker"
                                  data-series-kind="previous"
                                  className="border-muted-foreground/35 mb-px w-[38%] max-w-6 border-t"
                                />
                              )
                            ) : null}
                            {bucket.totalUsd > 0 ? (
                              <div
                                data-slot="sales-interval-bar"
                                data-series-kind="current"
                                className={cn(
                                  "dashboard-chart-bar bg-primary max-w-6 rounded-t-sm",
                                  showBucketComparison ? "w-[38%]" : "w-[52%]",
                                )}
                                style={{
                                  height: currentBarHeight,
                                  animationDelay: `${barDelayMs + (showBucketComparison ? 30 : 0)}ms`,
                                }}
                              />
                            ) : (
                              <span
                                data-slot="sales-interval-zero-marker"
                                data-series-kind="current"
                                className={cn(
                                  "border-primary/50 mb-px max-w-6 border-t",
                                  showBucketComparison ? "w-[38%]" : "w-[52%]",
                                )}
                              />
                            )}
                          </>
                        ) : (
                          <span className="border-muted-foreground/25 mb-1 w-10 border-t border-dashed" />
                        )}
                      </div>
                    </div>
                  </TooltipTrigger>
                  {bucket.isAvailable ? (
                    <TooltipContent side="top" className="grid min-w-64 gap-2 shadow-md">
                      <span className="font-heading font-semibold">{bucket.label}</span>
                      <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                        <span className="text-tooltip-primary inline-flex min-w-0 items-center gap-1.5 font-medium">
                          <span className="bg-tooltip-primary size-2 shrink-0 rounded-sm" aria-hidden="true" />
                          {showBucketComparison ? "Actual" : "Ventas"} ·{" "}
                          {formatPeriodRange(bucket.startDate, bucket.endDate)}
                        </span>
                        <span className="data-value font-semibold">{formatCurrencyUSD(bucket.totalUsd)}</span>
                      </span>
                      {showBucketComparison ? (
                        <>
                          <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
                            <span className="text-background/70 inline-flex min-w-0 items-center gap-1.5 font-medium">
                              <span className="bg-background/45 size-2 shrink-0 rounded-sm" aria-hidden="true" />
                              Anterior · {formatPeriodRange(bucket.comparisonStartDate, bucket.comparisonEndDate)}
                            </span>
                            <span className="data-value font-semibold">{formatCurrencyUSD(previousTotalUsd)}</span>
                          </span>
                          <span className="border-background/20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t pt-2">
                            <span className="font-medium">Resultado</span>
                            <span className={cn("data-value font-semibold", bucketComparison.className)}>
                              {bucketComparison.label}
                            </span>
                          </span>
                        </>
                      ) : null}
                    </TooltipContent>
                  ) : null}
                </Tooltip>
                <span
                  className={cn(
                    "max-w-full truncate text-xs font-semibold tracking-wide uppercase",
                    bucket.isAvailable ? "text-muted-foreground" : "text-muted-foreground/65",
                  )}
                  title={bucket.label}
                >
                  {bucket.label}
                </span>
                <span
                  className={cn(
                    "max-w-full truncate text-xs font-semibold tabular-nums",
                    (!bucket.isAvailable || bucket.totalUsd === 0) &&
                      "max-md:overflow-visible max-md:text-[11px] max-md:leading-tight max-md:whitespace-normal",
                    !bucket.isAvailable && "text-muted-foreground/65 italic",
                  )}
                  title={currentLabelTitle}
                >
                  {bucket.isAvailable && bucket.totalUsd === 0 ? "$0 en ventas" : currentLabel}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
