import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";

export type ConfirmationAmountRow = {
  label: string;
  usd: number | null;
  ves: number | null;
};

export function ConfirmationAmounts({
  details = [],
  total,
  extraTotals = [],
  rate,
  totalClassName,
  footerNote,
  "aria-label": ariaLabel,
}: {
  details?: ConfirmationAmountRow[];
  total: ConfirmationAmountRow;
  extraTotals?: ConfirmationAmountRow[];
  rate: string | null;
  totalClassName?: string;
  footerNote?: ReactNode;
  "aria-label"?: string;
}) {
  const totalRows = [total, ...extraTotals];

  const content = (
    <>
      <table className="w-full text-xs">
        <thead className="bg-muted/60 text-muted-foreground">
          <tr className="border-b">
            <th
              scope="col"
              className="operational-label px-3 pt-[calc(var(--spacing)*1+1px)] pb-[calc(var(--spacing)*1-1px)] text-left"
            >
              Importes
            </th>
            <th
              scope="col"
              className="operational-label px-2 pt-[calc(var(--spacing)*1+1px)] pb-[calc(var(--spacing)*1-1px)] text-right"
            >
              USD
            </th>
            <th
              scope="col"
              className="operational-label border-l px-3 pt-[calc(var(--spacing)*1+1px)] pb-[calc(var(--spacing)*1-1px)] text-right"
            >
              Bs.
            </th>
          </tr>
        </thead>
        <tbody className="divide-border/60 divide-y">
          {details.map((row) => (
            <tr key={row.label}>
              <th scope="row" className="px-3 py-1.5 text-left font-normal">
                {row.label}
              </th>
              <td className="data-value px-2 py-1.5 text-right whitespace-nowrap">
                {row.usd === null ? "—" : formatCurrencyUSD(row.usd)}
              </td>
              <td className="data-value text-muted-foreground border-l px-3 py-1.5 text-right font-normal whitespace-nowrap">
                {row.ves === null ? "—" : formatCurrencyVES(row.ves)}
              </td>
            </tr>
          ))}
          {totalRows.map((row, index) => (
            <tr
              key={`${row.label}-${index}`}
              className={cn(index === 0 && "border-t-foreground/30 border-t", "font-semibold", totalClassName)}
            >
              <th scope="row" className="px-3 py-2 text-left font-semibold">
                {row.label}
              </th>
              <td className="data-value px-2 py-2 text-right whitespace-nowrap">
                {row.usd === null ? "—" : formatCurrencyUSD(row.usd)}
              </td>
              <td className="data-value border-l px-3 py-2 text-right font-semibold whitespace-nowrap">
                {row.ves === null ? "—" : formatCurrencyVES(row.ves)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {footerNote && (
        <div className="bg-muted/20 text-muted-foreground border-t px-3 py-2 text-xs leading-snug">{footerNote}</div>
      )}
      {rate && (
        <p className="bg-muted/30 text-muted-foreground flex justify-between gap-2 border-t px-3 py-1.5 text-xs">
          Tasa aplicada <span className="data-value">{rate}</span>
        </p>
      )}
    </>
  );

  if (ariaLabel) {
    return (
      <section aria-label={ariaLabel} className="bg-card min-w-0 shrink-0 overflow-hidden rounded-md border">
        {content}
      </section>
    );
  }

  return <div className="bg-card min-w-0 shrink-0 overflow-hidden rounded-md border">{content}</div>;
}
