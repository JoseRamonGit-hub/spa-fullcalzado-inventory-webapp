import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { cn } from "@/lib/utils";
import type { SalesSummaryMetrics } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatInteger } from "@/utils/formatters";

const MISSING_VALUE = "—";

type SalesSummaryProps = {
  summary?: SalesSummaryMetrics | null;
  isPending: boolean;
  isError?: boolean;
};

export function SalesSummary({ summary, isPending, isError }: SalesSummaryProps) {
  if (isPending) return <MetricsSkeleton count={3} />;

  const resolvedSummary = isError ? null : (summary ?? null);
  const metrics = [
    {
      label: "Ventas",
      mobileLabel: "Ventas",
      value: resolvedSummary ? formatInteger(resolvedSummary.salesCount) : MISSING_VALUE,
    },
    {
      label: "Total producido USD",
      mobileLabel: "T. Producido USD",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.netUsd) : MISSING_VALUE,
    },
    {
      label: "Total producido Bs.",
      mobileLabel: "T. Producido Bs.",
      value: resolvedSummary ? formatCurrencyVES(resolvedSummary.netVes) : MISSING_VALUE,
    },
  ];

  return (
    <section aria-label="Resumen de ventas" className="grid shrink-0 grid-cols-3 border-b px-3 py-2.5 md:px-4">
      {metrics.map((metric, index) => (
        <div
          key={metric.label}
          className={cn(
            "min-w-0 pr-3 md:pr-4",
            index > 0 && "border-l pl-3 md:pl-4",
            index === metrics.length - 1 && "pr-0 md:pr-0",
          )}
        >
          <p className="text-muted-foreground truncate text-[10px] font-semibold uppercase">
            <span className="md:hidden">{metric.mobileLabel}</span>
            <span className="hidden md:inline">{metric.label}</span>
          </p>
          <div className="mt-1 flex items-center gap-1">
            <span className="truncate text-sm leading-tight font-semibold tabular-nums">{metric.value}</span>
          </div>
        </div>
      ))}
    </section>
  );
}
