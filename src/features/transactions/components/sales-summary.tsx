import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { SalesSummaryMetrics } from "@/types";
import { formatCurrencyUSD, formatCurrencyVES, formatInteger } from "@/utils/formatters";
import { roundCents } from "@/utils/money";

const MISSING_VALUE = "—";

type SalesSummaryProps = {
  summary?: SalesSummaryMetrics | null;
  isPending: boolean;
  isError?: boolean;
};

type BreakdownRowProps = {
  label: string;
  value: string;
  isTotal?: boolean;
  valueClassName?: string;
};

function BreakdownRow({ label, value, isTotal, valueClassName }: BreakdownRowProps) {
  return (
    <span
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4",
        isTotal && "border-background/20 border-t pt-1.5 font-semibold",
      )}
    >
      <span className={cn(!isTotal && "text-background/80")}>{label}</span>
      <span className={cn("data-value text-right", isTotal && "font-semibold", valueClassName)}>{value}</span>
    </span>
  );
}

function ProducedBreakdownTooltip({
  currency,
  total,
  returnsCredit,
  casheaReceivable,
  casheaVoidedReturn,
  net,
}: {
  currency: "USD" | "Bs.";
  total: number;
  returnsCredit: number;
  casheaReceivable: number;
  casheaVoidedReturn: number;
  net: number;
}) {
  const format = currency === "USD" ? formatCurrencyUSD : formatCurrencyVES;
  const formatNegative = (amount: number) => `−${format(Math.abs(amount))}`;
  const formatPositive = (amount: number) => `+${format(Math.abs(amount))}`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground -my-1 shrink-0"
          aria-label={`Desglose del total producido en ${currency}`}
        >
          <Info aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={6}
        className="grid min-w-60 gap-1.5 py-2.5 text-left text-balance shadow-md"
      >
        <BreakdownRow label="Total facturado" value={format(total)} />
        {casheaReceivable > 0 && (
          <BreakdownRow label="(-) Monto financiado Cashea" value={formatNegative(casheaReceivable)} />
        )}
        {returnsCredit > 0 && <BreakdownRow label="(-) Devoluciones" value={formatNegative(returnsCredit)} />}
        {casheaVoidedReturn > 0 && (
          <BreakdownRow
            label="(+) Cashea anulado por devolución"
            value={formatPositive(casheaVoidedReturn)}
            valueClassName="text-tooltip-success"
          />
        )}
        <BreakdownRow label="Total producido" value={format(net)} isTotal />
      </TooltipContent>
    </Tooltip>
  );
}

function hasCurrencyBreakdown(
  total: number | undefined,
  returnsCredit: number | undefined,
  casheaReceivable: number | undefined,
  casheaVoidedReturn: number | undefined,
): total is number {
  if (total == null) return false;
  return (
    roundCents(returnsCredit ?? 0) !== 0 ||
    roundCents(casheaReceivable ?? 0) !== 0 ||
    roundCents(casheaVoidedReturn ?? 0) !== 0
  );
}

export function SalesSummary({ summary, isPending, isError }: SalesSummaryProps) {
  if (isPending) return <MetricsSkeleton count={3} />;

  const resolvedSummary = isError ? null : (summary ?? null);
  const showUsdBreakdown =
    resolvedSummary != null &&
    hasCurrencyBreakdown(
      resolvedSummary.totalUsd,
      resolvedSummary.returnsCreditUsd,
      resolvedSummary.casheaReceivableUsd,
      resolvedSummary.casheaVoidedReturnUsd,
    );
  const showVesBreakdown =
    resolvedSummary != null &&
    hasCurrencyBreakdown(
      resolvedSummary.totalVes,
      resolvedSummary.returnsCreditVes,
      resolvedSummary.casheaReceivableVes,
      resolvedSummary.casheaVoidedReturnVes,
    );

  const metrics = [
    {
      label: "Ventas",
      mobileLabel: "Ventas",
      value: resolvedSummary ? formatInteger(resolvedSummary.salesCount) : MISSING_VALUE,
      tooltip: null,
    },
    {
      label: "Total producido USD",
      mobileLabel: "T. Producido USD",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.netUsd) : MISSING_VALUE,
      tooltip: showUsdBreakdown ? (
        <ProducedBreakdownTooltip
          currency="USD"
          total={resolvedSummary.totalUsd!}
          returnsCredit={resolvedSummary.returnsCreditUsd ?? 0}
          casheaReceivable={resolvedSummary.casheaReceivableUsd ?? 0}
          casheaVoidedReturn={resolvedSummary.casheaVoidedReturnUsd ?? 0}
          net={resolvedSummary.netUsd}
        />
      ) : null,
    },
    {
      label: "Total producido Bs.",
      mobileLabel: "T. Producido Bs.",
      value: resolvedSummary ? formatCurrencyVES(resolvedSummary.netVes) : MISSING_VALUE,
      tooltip: showVesBreakdown ? (
        <ProducedBreakdownTooltip
          currency="Bs."
          total={resolvedSummary.totalVes!}
          returnsCredit={resolvedSummary.returnsCreditVes ?? 0}
          casheaReceivable={resolvedSummary.casheaReceivableVes ?? 0}
          casheaVoidedReturn={resolvedSummary.casheaVoidedReturnVes ?? 0}
          net={resolvedSummary.netVes}
        />
      ) : null,
    },
  ];

  return (
    <section aria-label="Resumen de ventas" className="bg-card grid shrink-0 grid-cols-3 border-b px-3 py-2.5 md:px-4">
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
            {metric.tooltip}
          </div>
        </div>
      ))}
    </section>
  );
}
