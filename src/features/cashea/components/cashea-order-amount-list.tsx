import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { CasheaOrder } from "@/types";
import { getCasheaOrderAmountRows } from "../cashea-receivables";

type CasheaOrderAmountListProps = {
  order: Pick<
    CasheaOrder,
    | "total_usd"
    | "paid_today_usd"
    | "financed_usd"
    | "initial_coupon_usd"
    | "expected_net_usd"
    | "advance_discount_usd"
    | "iva_pct"
    | "islr_pct"
  >;
  variant?: "sheet" | "compact";
  footer?: ReactNode;
};

/** Bloque compartido del desglose monetario de una Orden Cashea (detalle lateral y diálogo de depósito). */
export function CasheaOrderAmountList({ order, variant = "sheet", footer }: CasheaOrderAmountListProps) {
  const rows = getCasheaOrderAmountRows(order);
  const isSheet = variant === "sheet";

  return (
    <dl className={isSheet ? "bg-card" : undefined}>
      {rows.map(({ label, value, isComponent }) => (
        <div
          key={label}
          className={cn(
            "flex items-center justify-between gap-3 text-xs",
            isSheet ? "border-border/40 min-h-8 border-b px-4 @sm:px-6" : "items-baseline py-1",
          )}
        >
          <dt className={cn("text-muted-foreground", isComponent && "pl-3")}>{label}</dt>
          <dd className={cn("data-value", isSheet && "text-end")}>{value}</dd>
        </div>
      ))}
      {footer}
    </dl>
  );
}
