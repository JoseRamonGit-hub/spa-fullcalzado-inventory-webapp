import { MetricsSkeleton } from "@/components/ui/metrics-skeleton";
import { cn } from "@/lib/utils";
import type { CasheaReceivableSummary } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { formatCasheaAgeDays, getCasheaOrderAgeDays } from "../cashea-receivables";

const MISSING_VALUE = "—";

type CasheaPendingSummaryProps = {
  summary?: CasheaReceivableSummary | null;
  isPending: boolean;
  isError?: boolean;
};

/** Saldo pendiente de Cashea para la fecha o el rango de fechas mostrado/elegido. */
export function CasheaPendingSummary({ summary, isPending, isError }: CasheaPendingSummaryProps) {
  if (isPending) return <MetricsSkeleton count={4} />;

  const resolvedSummary = isError ? null : (summary ?? null);
  const ageDays = resolvedSummary?.oldest_sale_date ? getCasheaOrderAgeDays(resolvedSummary.oldest_sale_date) : null;
  const metrics = [
    {
      label: "Saldo pendiente",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.financed_usd) : MISSING_VALUE,
    },
    {
      label: "Neto esperado",
      value: resolvedSummary ? formatCurrencyUSD(resolvedSummary.expected_net_usd) : MISSING_VALUE,
    },
    {
      label: "Órdenes pendientes",
      value: resolvedSummary ? formatInteger(resolvedSummary.orders_count) : MISSING_VALUE,
    },
    { label: "La más antigua", value: ageDays == null ? MISSING_VALUE : formatCasheaAgeDays(ageDays) },
  ];

  return (
    <section
      aria-label="Saldo pendiente Cashea"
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
          <p className="mt-1 truncate text-sm leading-tight font-semibold tabular-nums">{metric.value}</p>
        </div>
      ))}
    </section>
  );
}
