import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { CasheaReceivableSummary } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { formatCasheaDeductionUsd, getCasheaServicesTotalUsd } from "../data/cashea-receivables";

const MISSING_VALUE = "—";

type CasheaPendingSummaryProps = {
  totalSalesUsd?: number | null;
  summary?: CasheaReceivableSummary | null;
  isPending: boolean;
  isError?: boolean;
};

type BreakdownRowProps = {
  label: string;
  value: string;
  isSubRow?: boolean;
  isTotal?: boolean;
  valueClassName?: string;
};

function BreakdownRow({ label, value, isSubRow, isTotal, valueClassName }: BreakdownRowProps) {
  return (
    <span
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4",
        isSubRow && "pl-3 text-[11px]",
        isTotal && "border-background/20 border-t pt-1.5 font-semibold",
      )}
    >
      <span className={cn(!isTotal && (isSubRow ? "text-background/65" : "text-background/80"))}>{label}</span>
      <span className={cn("data-value text-right", isTotal && "font-semibold", valueClassName)}>{value}</span>
    </span>
  );
}

function formatAddition(amount: number) {
  return amount > 0 ? `+${formatCurrencyUSD(amount)}` : formatCurrencyUSD(0);
}

function SummaryBreakdownTooltip({
  label,
  contentClassName,
  children,
}: {
  label: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground -my-1 shrink-0"
          aria-label={label}
        >
          <Info aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={6}
        className={cn("grid min-w-60 gap-1.5 py-2.5 text-left text-balance shadow-md", contentClassName)}
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

function FinancedBreakdownTooltip({ summary }: { summary: CasheaReceivableSummary }) {
  const initialCouponUsd = summary.initial_coupon_usd;

  return (
    <SummaryBreakdownTooltip label="Desglose del monto financiado pendiente">
      <BreakdownRow label="Órdenes pendientes" value={formatCurrencyUSD(summary.total_usd)} />
      <BreakdownRow label="(-) Inicial" value={formatCasheaDeductionUsd(summary.paid_today_usd)} />
      {initialCouponUsd > 0 && (
        <BreakdownRow label="(-) Cupón de cuota inicial" value={formatCasheaDeductionUsd(initialCouponUsd)} />
      )}
      <BreakdownRow label="Monto financiado" value={formatCurrencyUSD(summary.financed_usd)} isTotal />
      {initialCouponUsd > 0 && (
        <>
          <BreakdownRow
            label="(+) Cupón de cuota inicial"
            value={formatAddition(initialCouponUsd)}
            valueClassName="text-tooltip-success"
          />
          <BreakdownRow label="Cuenta por cobrar" value={formatCurrencyUSD(summary.receivable_usd)} isTotal />
          <span className="text-background/65 text-[11px] leading-snug">
            El cupón de cuota inicial se suma al neto esperado sin descuento.
          </span>
        </>
      )}
    </SummaryBreakdownTooltip>
  );
}

function ExpectedNetBreakdownTooltip({ summary }: { summary: CasheaReceivableSummary }) {
  const initialCouponUsd = summary.initial_coupon_usd;
  const servicesTotalUsd = getCasheaServicesTotalUsd(summary);
  const hasTaxBreakdown = summary.iva_usd > 0 || summary.islr_usd > 0;

  return (
    <SummaryBreakdownTooltip label="Desglose del neto esperado" contentClassName="min-w-64">
      <BreakdownRow label="Monto financiado" value={formatCurrencyUSD(summary.financed_usd)} />
      <BreakdownRow label="(-) Servicios tecnológicos" value={formatCasheaDeductionUsd(servicesTotalUsd)} />
      {hasTaxBreakdown && (
        <>
          <BreakdownRow label="Servicios prestados" value={formatCurrencyUSD(summary.service_fee_usd)} isSubRow />
          <BreakdownRow label="(+) IVA" value={formatCurrencyUSD(summary.iva_usd)} isSubRow />
          <BreakdownRow label="(-) ISLR retenido" value={formatCasheaDeductionUsd(summary.islr_usd)} isSubRow />
        </>
      )}
      <BreakdownRow
        label="(-) Descuento sobre el monto financiado"
        value={formatCasheaDeductionUsd(summary.advance_discount_usd)}
      />
      {initialCouponUsd > 0 && (
        <BreakdownRow
          label="(+) Cupón de cuota inicial"
          value={formatAddition(initialCouponUsd)}
          valueClassName="text-tooltip-success"
        />
      )}
      <BreakdownRow label="Neto esperado" value={formatCurrencyUSD(summary.expected_net_usd)} isTotal />
    </SummaryBreakdownTooltip>
  );
}

export function CasheaPendingSummary({ totalSalesUsd, summary, isPending, isError }: CasheaPendingSummaryProps) {
  if (isPending) return <MetricsSkeleton count={4} />;

  const resolvedSummary = isError ? null : (summary ?? null);
  const hasBreakdown = resolvedSummary != null && resolvedSummary.orders_count > 0;
  const metrics = [
    {
      label: "Ventas totales",
      value: totalSalesUsd != null ? formatCurrencyUSD(totalSalesUsd) : MISSING_VALUE,
    },
    {
      label: "Monto financiado pendiente",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.financed_usd) : MISSING_VALUE,
      tooltip: hasBreakdown ? <FinancedBreakdownTooltip summary={resolvedSummary} /> : undefined,
    },
    {
      label: "Neto esperado",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.expected_net_usd) : MISSING_VALUE,
      tooltip: hasBreakdown ? <ExpectedNetBreakdownTooltip summary={resolvedSummary} /> : undefined,
    },
    {
      label: "Órdenes pendientes",
      value: resolvedSummary ? formatInteger(resolvedSummary.orders_count) : MISSING_VALUE,
    },
  ];

  return (
    <section
      aria-label="Resumen de órdenes pendientes Cashea"
      className="grid shrink-0 grid-cols-2 border-b px-3 py-2.5 md:grid-cols-4 md:px-4"
    >
      {metrics.map((metric, index) => (
        <div
          key={metric.label}
          className={cn(
            "min-w-0 pr-3 md:pr-4",
            index < 2 ? "border-b pb-2 md:border-b-0 md:pb-0" : "pt-2 md:pt-0",
            index === 0 ? "pl-0" : index % 2 === 1 ? "border-l pl-3 md:pl-4" : "pl-0 md:border-l md:pl-4",
          )}
        >
          <p className="text-muted-foreground truncate text-[10px] font-semibold uppercase">{metric.label}</p>
          <div className="mt-1 flex items-center gap-1">
            <span className="truncate text-sm leading-tight font-semibold tabular-nums">{metric.value}</span>
            {metric.tooltip}
          </div>
        </div>
      ))}
    </section>
  );
}
