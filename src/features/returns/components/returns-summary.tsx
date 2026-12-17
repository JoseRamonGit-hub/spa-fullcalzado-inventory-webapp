import type { CalendarDateRange, ReturnWithRelations } from "@/types";
import { CurrencyStack } from "@/components/ui/currency-stack";
import { cn } from "@/lib/utils";
import { formatCalendarDateString } from "@/utils/formatters";
import { getReturnsSummary } from "../return-display";

type ReturnsSummaryProps = CalendarDateRange & {
  returns?: readonly ReturnWithRelations[] | null;
  isError?: boolean;
};

export function ReturnsSummary({ from, to, returns, isError }: ReturnsSummaryProps) {
  const resolvedReturns = isError ? null : (returns ?? null);
  const summary = resolvedReturns ? getReturnsSummary(resolvedReturns) : null;
  const label =
    from && to && from !== to
      ? `Resumen del ${formatCalendarDateString(from)} al ${formatCalendarDateString(to)}`
      : from || to
        ? `Resumen del ${formatCalendarDateString(from ?? to)}`
        : "Resumen de los últimos 30 días";
  const metrics: ReadonlyArray<{ label: string; value: string; tone?: "refund" | "exchange" }> = [
    { label: "Operaciones", value: summary ? String(summary.operations) : "—" },
    {
      label: "Entradas",
      value: summary ? `${summary.entries} ${summary.entries === 1 ? "unidad" : "unidades"}` : "—",
      tone: summary ? "refund" : undefined,
    },
    {
      label: "Salidas",
      value: summary ? `${summary.exits} ${summary.exits === 1 ? "unidad" : "unidades"}` : "—",
      tone: summary ? "exchange" : undefined,
    },
  ];

  return (
    <section className="bg-card shrink-0 border-b px-3 py-2.5 md:px-4" aria-label={label}>
      <div className="grid grid-cols-2 md:grid-cols-4">
        {metrics.map((metric, index) => (
          <div
            key={metric.label}
            className={cn(
              "min-w-0 pr-3 md:pr-4",
              index < 2 ? "border-b pb-2 md:border-b-0 md:pb-0" : "pt-2 md:pt-0",
              index === 0 ? "pl-0" : index % 2 === 1 ? "border-l pl-3 md:pl-4" : "pl-0 md:border-l md:pl-4",
            )}
          >
            <p className="text-muted-foreground text-[10px] font-semibold uppercase">{metric.label}</p>
            <p
              className={cn(
                "mt-1 text-sm leading-tight font-semibold tabular-nums",
                metric.tone === "refund" && "text-refund",
                metric.tone === "exchange" && "text-exchange",
              )}
            >
              {metric.value}
            </p>
          </div>
        ))}

        <div className="min-w-0 border-l pt-2 pl-3 md:pt-0 md:pl-4">
          <p className="text-muted-foreground text-[10px] font-semibold uppercase">Crédito generado</p>
          {summary ? (
            <CurrencyStack usd={summary.creditUsd} ves={summary.creditVes} />
          ) : (
            <p className="mt-1 text-sm leading-tight font-semibold tabular-nums">—</p>
          )}
        </div>
      </div>
    </section>
  );
}
