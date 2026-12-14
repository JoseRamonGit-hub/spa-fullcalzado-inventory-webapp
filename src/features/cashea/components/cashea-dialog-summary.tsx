import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD } from "@/utils/formatters";
import { CasheaInvoiceNumber } from "./cashea-order-primitives";

export type CasheaDialogSummaryRow = {
  label: string;
  value: ReactNode;
  isKey?: boolean;
};

type CasheaDialogSummaryProps = {
  label: string;
  rows: CasheaDialogSummaryRow[];
  variant?: "default" | "card";
  heading?: ReactNode;
  headingRight?: ReactNode;
  className?: string;
};

export function CasheaDialogSummary({
  label,
  rows,
  variant = "default",
  heading,
  headingRight,
  className,
}: CasheaDialogSummaryProps) {
  const isCard = variant === "card";

  const list = (
    <dl
      aria-label={label}
      className={cn("divide-border/50 divide-y text-[13px]", isCard ? "bg-card" : "border-y", !isCard && className)}
    >
      {rows.map((row) => (
        <div
          key={row.label}
          className={cn(
            "flex min-h-8 items-baseline justify-between gap-4 py-1.5",
            isCard && "px-3",
            row.isKey && "border-t-foreground/30 -mt-px border-t py-2",
            row.isKey && isCard && "bg-muted/35",
          )}
        >
          <dt className={cn(row.isKey ? "text-foreground font-medium" : "text-muted-foreground font-normal")}>
            {row.label}
          </dt>
          <dd
            className={cn(
              "data-value text-foreground min-w-0 text-right [overflow-wrap:anywhere]",
              row.isKey ? "font-semibold" : "font-normal",
            )}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );

  if (!isCard) return list;

  return (
    <div className={cn("bg-card shrink-0 overflow-hidden rounded-md border", className)}>
      {heading && (
        <div className="bg-muted/60 operational-label text-muted-foreground flex min-h-8 items-center justify-between gap-3 border-b px-3">
          <span>{heading}</span>
          {headingRight && <span>{headingRight}</span>}
        </div>
      )}
      {list}
    </div>
  );
}

type CasheaOrderSummarySource = Pick<
  CasheaOrder,
  "invoice_number" | "sale_date" | "total_usd" | "paid_today_usd" | "financed_usd" | "initial_coupon_usd"
>;

export function CasheaOrderSummary({
  order,
  label = "Datos de la orden",
  variant = "default",
  heading,
  showInvoice = true,
  className,
}: {
  order: CasheaOrderSummarySource;
  label?: string;
  variant?: "default" | "card";
  heading?: ReactNode;
  showInvoice?: boolean;
  className?: string;
}) {
  const rows: CasheaDialogSummaryRow[] = [
    ...(showInvoice ? [{ label: "Factura", value: <CasheaOrderInvoice order={order} /> }] : []),
    { label: "Total de la orden", value: formatCurrencyUSD(order.total_usd) },
    { label: "Inicial", value: formatCurrencyUSD(order.paid_today_usd) },
    { label: "Monto financiado", value: formatCurrencyUSD(order.financed_usd) },
    ...(order.initial_coupon_usd > 0
      ? [{ label: "Cupón de cuota inicial", value: formatCurrencyUSD(order.initial_coupon_usd) }]
      : []),
  ];

  return (
    <CasheaDialogSummary
      label={label}
      variant={variant}
      heading={heading}
      headingRight={variant === "card" && heading ? "USD" : undefined}
      className={className}
      rows={rows}
    />
  );
}

export function CasheaOrderInvoice({
  order,
  withLabel,
}: {
  order: Pick<CasheaOrder, "invoice_number" | "sale_date">;
  withLabel?: boolean;
}) {
  return (
    <>
      <CasheaInvoiceNumber value={order.invoice_number} withLabel={withLabel} />
      <span className="text-muted-foreground"> · {formatCalendarDateString(order.sale_date)}</span>
    </>
  );
}

type CasheaDialogWarningProps = {
  role?: "note" | "status";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function CasheaDialogWarning({ role = "note", children, action, className }: CasheaDialogWarningProps) {
  return (
    <div
      role={role}
      className={cn(
        "border-warning/40 bg-warning/10 flex gap-2.5 rounded-md border px-3 py-2 text-xs leading-snug",
        action && "flex-wrap items-center justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 gap-2">
        <TriangleAlert className="text-warning mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <div className="text-warning-foreground dark:text-warning flex min-w-0 flex-col gap-1">{children}</div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

type CasheaDialogErrorProps = {
  children: ReactNode;
  onRetry?: () => void;
  isRetrying?: boolean;
  className?: string;
};

export function CasheaDialogError({ children, onRetry, isRetrying, className }: CasheaDialogErrorProps) {
  return (
    <div
      role="alert"
      className={cn(
        "border-destructive/30 bg-destructive/8 text-destructive flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs font-medium",
        className,
      )}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {onRetry && (
        <Button type="button" variant="outline" size="xs" disabled={isRetrying} onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
