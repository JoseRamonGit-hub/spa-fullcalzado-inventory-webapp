import type { CasheaOrder } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { getCasheaDeductionsUsd } from "../cashea-receivables";

type AmountRow = { label: string; value: string; isComponent?: boolean };

type OrderAmounts = Pick<
  CasheaOrder,
  "total_usd" | "paid_today_usd" | "financed_usd" | "expected_net_usd" | "advance_discount_usd" | "iva_pct" | "islr_pct"
> & { initial_coupon_usd?: number };

export function getCasheaOrderAmountRows(order: OrderAmounts): AmountRow[] {
  const deductions = getCasheaDeductionsUsd(order);
  const initialCouponUsd = order.initial_coupon_usd ?? 0;
  const breakdown = [];
  if (order.iva_pct != null && order.islr_pct != null) {
    const services = (Math.round(deductions * 100) - Math.round(order.advance_discount_usd * 100)) / 100;
    breakdown.push(
      { label: "Servicios tecnológicos (con IVA e ISLR)", value: formatCurrencyUSD(services), isComponent: true },
      {
        label: "Descuento sobre el monto financiado",
        value: formatCurrencyUSD(order.advance_discount_usd),
        isComponent: true,
      },
    );
  }
  return [
    { label: "Total de la orden", value: formatCurrencyUSD(order.total_usd) },
    { label: "Inicial", value: formatCurrencyUSD(order.paid_today_usd) },
    { label: "Monto financiado", value: formatCurrencyUSD(order.financed_usd) },
    { label: "Total de deducciones", value: formatCurrencyUSD(-deductions || 0) },
    ...breakdown,
    ...(initialCouponUsd > 0
      ? [{ label: "Pago de cupón por cuota inicial", value: formatCurrencyUSD(initialCouponUsd) }]
      : []),
  ];
}
