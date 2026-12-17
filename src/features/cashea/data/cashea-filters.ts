import type { CalendarDateRange, CasheaOrder, CasheaOrdersFilter } from "@/types";
import {
  formatDateForBackend,
  formatInteger,
  getCalendarDateDiffDays,
  normalizeCalendarDateRange,
  shiftCalendarDate,
} from "@/utils/formatters";
import { normalizeSearchValue } from "@/utils/search";
import { CASHEA_DEFAULT_PERIOD_DAYS, DEFAULT_CASHEA_STATUS_FILTER, type CasheaStatusFilter } from "./cashea-constants";

const CASHEA_LATE_ORDER_DAYS = 15;

type CasheaOrdersSearch = CalendarDateRange & {
  status?: CasheaStatusFilter;
};

export function resolveCasheaOrdersFilter(
  search: CasheaOrdersSearch,
  today = formatDateForBackend(new Date()),
): CasheaOrdersFilter {
  const statusFilter = search.status ?? DEFAULT_CASHEA_STATUS_FILTER;
  const status = statusFilter === "all" ? null : statusFilter;
  const { from, to } = normalizeCalendarDateRange(search);

  if (from || to) return { status, from, to };
  if (status === "pending") return { status };

  return { status, from: shiftCalendarDate(today, -CASHEA_DEFAULT_PERIOD_DAYS) };
}

export function resolveCasheaOrderCountFilters(
  range: CalendarDateRange = {},
  today = formatDateForBackend(new Date()),
): Record<CasheaStatusFilter, CasheaOrdersFilter> {
  return {
    pending: resolveCasheaOrdersFilter({ ...range, status: "pending" }, today),
    collected: resolveCasheaOrdersFilter({ ...range, status: "collected" }, today),
    voided: resolveCasheaOrdersFilter({ ...range, status: "voided" }, today),
    all: resolveCasheaOrdersFilter({ ...range, status: "all" }, today),
  };
}

export function getCasheaOrderAgeDays(saleDate: string, today = formatDateForBackend(new Date())): number | null {
  return getCalendarDateDiffDays(saleDate, today);
}

export function formatCasheaAgeDays(days: number | null) {
  if (days == null) return "—";
  return `${formatInteger(days)} ${days === 1 ? "día" : "días"}`;
}

export function isCasheaOrderLate(order: Pick<CasheaOrder, "status">, ageDays: number | null) {
  return order.status === "pending" && ageDays != null && ageDays >= CASHEA_LATE_ORDER_DAYS;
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
