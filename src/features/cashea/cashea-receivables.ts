import type {
  CalendarDateRange,
  CasheaOrder,
  CasheaOrderStatus,
  CasheaOrdersFilter,
  CasheaReceivableSummary,
  CasheaVoidReason,
} from "@/types";
import { formatDateForBackend, formatInteger, isCalendarDate, normalizeCalendarDateRange } from "@/utils/formatters";
import { normalizeSearchValue } from "@/utils/search";

export const casheaStatusFilters = ["pending", "collected", "voided", "all"] as const;

export type CasheaStatusFilter = (typeof casheaStatusFilters)[number];

export const DEFAULT_CASHEA_STATUS_FILTER: CasheaStatusFilter = "pending";

export const casheaStatusFilterLabels: Record<CasheaStatusFilter, string> = {
  pending: "Pendientes",
  collected: "Cobradas",
  voided: "Anuladas",
  all: "Todas",
};

export const casheaOrderStatusLabels: Record<CasheaOrderStatus, string> = {
  pending: "Pendiente",
  collected: "Cobrada",
  voided: "Anulada",
};

export const casheaOrderStatusBadgeVariants: Record<CasheaOrderStatus, "warning" | "success" | "destructive"> = {
  pending: "warning",
  collected: "success",
  voided: "destructive",
};

export const casheaVoidReasonLabels: Record<CasheaVoidReason, string> = {
  customer_return: "Devolución del cliente",
  registration_error: "Error de registro",
};

const DEFAULT_PERIOD_DAYS = 30;

export { isCalendarDate };

function calendarDateToUtcTime(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function subtractCalendarDays(dateString: string, days: number) {
  const date = new Date(calendarDateToUtcTime(dateString));
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export type CasheaOrdersSearch = CalendarDateRange & {
  status?: CasheaStatusFilter;
};

export function getCasheaDefaultPeriodLabel(status: CasheaStatusFilter) {
  return status === "pending" ? "Cualquier fecha" : `Últimos ${DEFAULT_PERIOD_DAYS} días`;
}

export function resolveCasheaOrdersFilter(
  search: CasheaOrdersSearch,
  today = formatDateForBackend(new Date()),
): CasheaOrdersFilter {
  const statusFilter = search.status ?? DEFAULT_CASHEA_STATUS_FILTER;
  const status = statusFilter === "all" ? null : statusFilter;
  const { from, to } = normalizeCalendarDateRange(search);

  if (from || to) return { status, from, to };
  if (status === "pending") return { status };

  return { status, from: subtractCalendarDays(today, DEFAULT_PERIOD_DAYS) };
}

export function getCasheaOrderAgeDays(saleDate: string, today = formatDateForBackend(new Date())): number | null {
  if (!isCalendarDate(saleDate) || !isCalendarDate(today)) return null;

  return Math.round((calendarDateToUtcTime(today) - calendarDateToUtcTime(saleDate)) / 86_400_000);
}

export function formatCasheaAgeDays(days: number | null) {
  if (days == null) return "—";
  return `${formatInteger(days)} ${days === 1 ? "día" : "días"}`;
}

export const CASHEA_LATE_ORDER_DAYS = 15;

export function isCasheaOrderLate(order: Pick<CasheaOrder, "status">, ageDays: number | null) {
  return order.status === "pending" && ageDays != null && ageDays >= CASHEA_LATE_ORDER_DAYS;
}

export function getCasheaDeductionsUsd(
  order: Pick<CasheaOrder, "financed_usd" | "expected_net_usd"> & { initial_coupon_usd?: number },
) {
  return (
    (Math.round(order.financed_usd * 100) +
      Math.round((order.initial_coupon_usd ?? 0) * 100) -
      Math.round(order.expected_net_usd * 100)) /
    100
  );
}

/** Redondeo estándar al centavo (half-away-from-zero), idéntico a `round(numeric, 2)` en PostgreSQL. */
function roundPctCents(baseCents: number, pct: number): number {
  const basisPoints = Math.round(pct * 100);
  const numerator = baseCents * basisPoints;
  const sign = numerator < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(numerator) + 5_000) / 10_000);
}

export type CasheaOrdersTotals = {
  count: number;
  totalUsd: number;
  paidTodayUsd: number;
  financedUsd: number;
  initialCouponUsd: number;
  serviceFeeUsd: number;
  ivaUsd: number;
  islrUsd: number;
  advanceDiscountUsd: number;
  expectedNetUsd: number;
};

export type SummableCasheaOrder = Pick<
  CasheaOrder,
  | "status"
  | "total_usd"
  | "financed_usd"
  | "initial_coupon_usd"
  | "service_fee_pct"
  | "advance_fee_pct"
  | "iva_pct"
  | "islr_pct"
  | "expected_net_usd"
> & {
  paid_today_usd?: number;
  advance_discount_usd?: number;
};

export function sumCasheaOrders(orders: readonly SummableCasheaOrder[]): CasheaOrdersTotals {
  let totalCents = 0;
  let paidTodayCents = 0;
  let financedCents = 0;
  let initialCouponCents = 0;
  let serviceFeeCents = 0;
  let ivaCents = 0;
  let islrCents = 0;
  let advanceDiscountCents = 0;
  let expectedNetCents = 0;

  type RateGroup = {
    totalCents: number;
    financedCents: number;
    initialCouponCents: number;
    serviceFeePct: number;
    advanceFeePct: number;
    ivaPct: number;
    islrPct: number;
  };
  const rateGroups = new Map<string, RateGroup>();

  for (const order of orders) {
    const orderTotalCents = Math.round(order.total_usd * 100);
    const orderFinancedCents = Math.round(order.financed_usd * 100);
    const orderInitialCouponCents = Math.round((order.initial_coupon_usd ?? 0) * 100);
    const orderPaidTodayCents =
      order.paid_today_usd != null
        ? Math.round(order.paid_today_usd * 100)
        : orderTotalCents - orderFinancedCents - orderInitialCouponCents;

    totalCents += orderTotalCents;
    paidTodayCents += orderPaidTodayCents;
    financedCents += orderFinancedCents;
    initialCouponCents += orderInitialCouponCents;

    if (order.iva_pct == null || order.islr_pct == null) {
      const orderExpectedNetCents = Math.round(order.expected_net_usd * 100);
      const orderAdvanceDiscountCents =
        order.advance_discount_usd != null
          ? Math.round(order.advance_discount_usd * 100)
          : roundPctCents(orderFinancedCents, order.advance_fee_pct);
      advanceDiscountCents += orderAdvanceDiscountCents;
      serviceFeeCents +=
        orderFinancedCents + orderInitialCouponCents - orderExpectedNetCents - orderAdvanceDiscountCents;
      expectedNetCents += orderExpectedNetCents;
      continue;
    }

    const key = `${order.service_fee_pct}|${order.advance_fee_pct}|${order.iva_pct}|${order.islr_pct}`;
    const group = rateGroups.get(key);
    if (group) {
      group.totalCents += orderTotalCents;
      group.financedCents += orderFinancedCents;
      group.initialCouponCents += orderInitialCouponCents;
    } else {
      rateGroups.set(key, {
        totalCents: orderTotalCents,
        financedCents: orderFinancedCents,
        initialCouponCents: orderInitialCouponCents,
        serviceFeePct: order.service_fee_pct,
        advanceFeePct: order.advance_fee_pct,
        ivaPct: order.iva_pct,
        islrPct: order.islr_pct,
      });
    }
  }

  for (const group of rateGroups.values()) {
    const groupServiceFeeCents = roundPctCents(group.totalCents, group.serviceFeePct);
    const groupAdvanceFeeCents = roundPctCents(group.financedCents, group.advanceFeePct);
    const groupIvaCents = roundPctCents(groupServiceFeeCents, group.ivaPct);
    const groupIslrCents = roundPctCents(groupServiceFeeCents, group.islrPct);

    serviceFeeCents += groupServiceFeeCents;
    advanceDiscountCents += groupAdvanceFeeCents;
    ivaCents += groupIvaCents;
    islrCents += groupIslrCents;
    expectedNetCents +=
      group.financedCents -
      groupAdvanceFeeCents -
      groupServiceFeeCents -
      groupIvaCents +
      groupIslrCents +
      group.initialCouponCents;
  }

  return {
    count: orders.length,
    totalUsd: totalCents / 100,
    paidTodayUsd: paidTodayCents / 100,
    financedUsd: financedCents / 100,
    initialCouponUsd: initialCouponCents / 100,
    serviceFeeUsd: serviceFeeCents / 100,
    ivaUsd: ivaCents / 100,
    islrUsd: islrCents / 100,
    advanceDiscountUsd: advanceDiscountCents / 100,
    expectedNetUsd: expectedNetCents / 100,
  };
}

export function sumCasheaOrdersTotalUsd(orders: readonly Pick<CasheaOrder, "total_usd">[]): number {
  let totalCents = 0;

  for (const order of orders) {
    totalCents += Math.round(order.total_usd * 100);
  }

  return totalCents / 100;
}

export function getCasheaPendingSummary(orders: readonly SummableCasheaOrder[]): CasheaOrdersTotals {
  return sumCasheaOrders(orders.filter((order) => order.status === "pending"));
}

export function summarizePendingCasheaOrders(
  orders: readonly (SummableCasheaOrder & Pick<CasheaOrder, "sale_date">)[],
): CasheaReceivableSummary {
  const pending = orders.filter((order) => order.status === "pending");
  const totals = sumCasheaOrders(pending);
  let oldestSaleDate: string | null = null;

  for (const order of pending) {
    if (oldestSaleDate == null || order.sale_date < oldestSaleDate) {
      oldestSaleDate = order.sale_date;
    }
  }

  return {
    orders_count: totals.count,
    total_usd: totals.totalUsd,
    paid_today_usd: totals.paidTodayUsd,
    financed_usd: totals.financedUsd,
    initial_coupon_usd: totals.initialCouponUsd,
    service_fee_usd: totals.serviceFeeUsd,
    iva_usd: totals.ivaUsd,
    islr_usd: totals.islrUsd,
    advance_discount_usd: totals.advanceDiscountUsd,
    expected_net_usd: totals.expectedNetUsd,
    oldest_sale_date: oldestSaleDate,
  };
}

export function searchCasheaOrders<TOrder extends Pick<CasheaOrder, "order_number" | "invoice_number">>(
  orders: TOrder[],
  search: string,
): TOrder[] {
  const query = normalizeSearchValue(search);
  if (!query) return orders;

  return orders.filter(
    (order) =>
      normalizeSearchValue(order.order_number).includes(query) ||
      normalizeSearchValue(order.invoice_number).includes(query),
  );
}
