import type { ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD } from "@/utils/formatters";
import { getCasheaReceivableUsd } from "../cashea-receivables";

export type CasheaDialogSummaryRow = {
  label: string;
  value: ReactNode;
  isKey?: boolean;
  fullWidth?: boolean;
};

function computeTwoColumnLayout(rows: readonly CasheaDialogSummaryRow[]) {
  let rowIndex = 0;
  let colIndex = 0;
  const placed = rows.map((row, index) => {
    if (row.fullWidth) {
      if (colIndex === 1) {
        rowIndex += 1;
        colIndex = 0;
      }
      const result = { rowIndex, isRightColumn: false, fullWidth: true, isLastMobile: index === rows.length - 1 };
      rowIndex += 1;
      return result;
    }
    const result = {
      rowIndex,
      isRightColumn: colIndex === 1,
      fullWidth: false,
      isLastMobile: index === rows.length - 1,
    };
    if (colIndex === 1) {
      rowIndex += 1;
      colIndex = 0;
    } else {
      colIndex = 1;
    }
    return result;
  });
  const maxRow = placed.reduce((max, item) => Math.max(max, item.rowIndex), 0);
  return placed.map((item) => ({ ...item, isLastDesktop: item.rowIndex === maxRow }));
}

type CasheaDialogSummaryProps = {
  label: string;
  rows: CasheaDialogSummaryRow[];
  variant?: "default" | "card";
  heading?: ReactNode;
  headingRight?: ReactNode;
  columns?: 1 | 2;
  className?: string;
};

export function CasheaDialogSummary({
  label,
  rows,
  variant = "default",
  heading,
  headingRight,
  columns = 1,
  className,
}: CasheaDialogSummaryProps) {
  const isCard = variant === "card";
  const isTwoColumn = columns === 2;

  const gridPositions = isCard && isTwoColumn ? computeTwoColumnLayout(rows) : null;

  const list = (
    <dl
      aria-label={label}
      className={cn(
        isCard ? "bg-card text-xs" : "divide-border/60 divide-y border-y text-sm",
        isCard && !isTwoColumn && "divide-border/60 divide-y",
        isCard && isTwoColumn && "grid sm:grid-cols-2",
        !isCard && className,
      )}
    >
      {rows.map((row, index) => {
        const position = gridPositions?.[index];
        return (
          <div
            key={row.label}
            className={cn(
              "flex min-h-8 items-baseline justify-between gap-3 px-3 py-1.5",
              position && "border-border/60 border-b",
              position?.isLastMobile && "border-b-0",
              position?.isLastDesktop && "sm:border-b-0",
              position?.isRightColumn && "sm:border-l",
              position?.fullWidth && "sm:col-span-2",
              row.isKey && "bg-muted/50",
            )}
          >
            <dt className={cn("text-muted-foreground", row.isKey && "text-foreground font-medium")}>{row.label}</dt>
            <dd className={cn("data-value min-w-0 text-right [overflow-wrap:anywhere]", row.isKey && "font-semibold")}>
              {row.value}
            </dd>
          </div>
        );
      })}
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
  columns = 1,
  className,
}: {
  order: CasheaOrderSummarySource;
  label?: string;
  variant?: "default" | "card";
  heading?: ReactNode;
  columns?: 1 | 2;
  className?: string;
}) {
  const receivableUsd = getCasheaReceivableUsd(order);
  const isTwoColumn = variant === "card" && columns === 2;

  const rows: CasheaDialogSummaryRow[] = [
    { label: "Factura", value: <CasheaOrderInvoice order={order} />, fullWidth: isTwoColumn },
    { label: "Total de la orden", value: formatCurrencyUSD(order.total_usd) },
    { label: "Inicial", value: formatCurrencyUSD(order.paid_today_usd) },
    { label: "Monto financiado", value: formatCurrencyUSD(order.financed_usd) },
    ...(order.initial_coupon_usd > 0
      ? [{ label: "Cupón de cuota inicial", value: formatCurrencyUSD(order.initial_coupon_usd) }]
      : []),
    {
      label: "Por cobrar Cashea",
      value: formatCurrencyUSD(receivableUsd),
      isKey: true,
      fullWidth: isTwoColumn && order.initial_coupon_usd === 0 ? false : isTwoColumn,
    },
  ];

  return (
    <CasheaDialogSummary
      label={label}
      variant={variant}
      heading={heading}
      headingRight={variant === "card" && heading ? "USD" : undefined}
      columns={columns}
      className={className}
      rows={rows}
    />
  );
}

export function CasheaOrderInvoice({ order }: { order: Pick<CasheaOrder, "invoice_number" | "sale_date"> }) {
  return (
    <>
      {order.invoice_number}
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
        "border-warning/40 bg-warning/10 flex gap-2.5 rounded-md border px-3 py-2.5 text-xs leading-snug",
        action && "flex-wrap items-center justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 gap-2.5">
        <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden="true" />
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
