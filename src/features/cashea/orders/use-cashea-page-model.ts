import { useDeferredValue, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Route } from "@/routes/_app/receivables/cashea";
import type { CalendarDateRange, CasheaOrder, CasheaOrdersFilter } from "@/types";
import { formatCalendarDateString } from "@/utils/formatters";
import {
  casheaOrderStatusLabels,
  DEFAULT_CASHEA_STATUS_FILTER,
  type CasheaStatusFilter,
} from "../data/cashea-constants";
import { canCollectOrder } from "../shared/cashea-order-actions";
import { resolveCasheaOrdersFilter, searchCasheaOrders } from "../data/cashea-filters";
import { sumCasheaOrders, summarizePendingCasheaOrders } from "../data/cashea-receivables";
import {
  useCasheaOrder,
  useCasheaOrderCounts,
  useCasheaOrders,
  useCasheaOrdersForCashClose,
  useCasheaReceivableSummary,
} from "../data/use-cashea-queries";

type CasheaPageMode = "onlyOrder" | "cashClose" | "standard";

function getEmptyMessage(mode: CasheaPageMode, filter: CasheaOrdersFilter, hasRange: boolean, search: string) {
  if (mode === "onlyOrder") return "No encontramos la orden en el negocio activo.";
  if (search.trim()) return `Ninguna orden o factura coincide con «${search.trim()}».`;

  const subject = filter.status
    ? `órdenes Cashea en estado ${casheaOrderStatusLabels[filter.status].toLowerCase()}`
    : "órdenes Cashea";

  if (hasRange) return `No hay ${subject} en el rango elegido.`;
  if (filter.from) return `No hay ${subject} desde el ${formatCalendarDateString(filter.from)}.`;
  return `No hay ${subject}.`;
}

function countOrdersByStatus(orders: readonly CasheaOrder[]) {
  const counts: Record<CasheaStatusFilter, number> = { pending: 0, collected: 0, voided: 0, all: 0 };
  for (const order of orders) {
    counts[order.status]++;
    counts.all++;
  }
  return counts;
}

export function useCasheaPageModel() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/receivables/cashea" });

  const onlyOrder = Boolean(search.orderId && search.onlyOrder);
  const ledgerDate = !onlyOrder && search.cashClose && search.from === search.to ? search.from : undefined;
  const mode: CasheaPageMode = onlyOrder ? "onlyOrder" : ledgerDate ? "cashClose" : "standard";
  const closedAt = search.cashClose === "day" ? undefined : search.cashClose;

  const isOrderSheetOpen = Boolean(search.orderId) && !(mode === "onlyOrder" && search.sheet === "closed");
  const status = search.status ?? DEFAULT_CASHEA_STATUS_FILTER;
  const range: CalendarDateRange = { from: search.from, to: search.to };
  const filter = resolveCasheaOrdersFilter(search);
  const hasRange = Boolean(search.from || search.to);

  const ordersQuery = useCasheaOrders(filter, mode === "standard");
  const ledgerQuery = useCasheaOrdersForCashClose(mode === "cashClose" ? ledgerDate : undefined, closedAt);
  const rangeCountsQuery = useCasheaOrderCounts(range, mode !== "cashClose");
  const summaryRange: CalendarDateRange = mode === "onlyOrder" ? {} : { from: filter.from, to: filter.to };
  const receivableSummaryQuery = useCasheaReceivableSummary(summaryRange, mode !== "cashClose");

  const listQuery = mode === "cashClose" ? ledgerQuery : ordersQuery;
  const listOrder =
    mode !== "onlyOrder" && search.orderId ? listQuery.data?.find((order) => order.id === search.orderId) : undefined;
  const orderQuery = useCasheaOrder(search.orderId, listOrder);
  const sheetOrder = orderQuery.data ?? null;

  const tableQuery = mode === "onlyOrder" ? orderQuery : listQuery;
  const tableError = tableQuery.isError && !tableQuery.data;

  const [searchInput, setSearchInput] = useState("");
  const deferredSearch = useDeferredValue(searchInput);

  const rawOrders =
    mode === "cashClose" && status !== "all"
      ? listQuery.data?.filter((order) => order.status === status)
      : listQuery.data;
  const visibleOrders =
    mode === "onlyOrder" ? (sheetOrder ? [sheetOrder] : []) : searchCasheaOrders(rawOrders ?? [], deferredSearch);

  const statusCounts =
    mode === "cashClose"
      ? ledgerQuery.data
        ? countOrdersByStatus(ledgerQuery.data)
        : undefined
      : rangeCountsQuery.data;

  const pendingSummary =
    mode === "cashClose"
      ? ledgerQuery.data
        ? summarizePendingCasheaOrders(ledgerQuery.data)
        : null
      : (receivableSummaryQuery.data ?? null);
  const isPendingSummaryLoading = mode === "cashClose" ? ledgerQuery.isPending : receivableSummaryQuery.isPending;
  const isPendingSummaryError =
    mode === "cashClose"
      ? ledgerQuery.isError && !ledgerQuery.data
      : receivableSummaryQuery.isError && !receivableSummaryQuery.data;

  const totalSalesUsd = tableQuery.isPending || tableError ? null : sumCasheaOrders(visibleOrders).totalUsd;

  const [selectedOrderIds, setSelectedOrderIds] = useState<ReadonlySet<string>>(new Set());
  const selectedOrders = visibleOrders.filter((order) => selectedOrderIds.has(order.id) && canCollectOrder(order));

  const selectOrders = (targets: CasheaOrder[], selected: boolean) => {
    setSelectedOrderIds((current) => {
      const next = new Set(current);
      for (const order of targets) {
        if (selected) next.add(order.id);
        else next.delete(order.id);
      }
      return next;
    });
  };

  const deselectOrderIds = (orderIds: readonly string[]) => {
    setSelectedOrderIds((current) => {
      let changed = false;
      const next = new Set(current);
      for (const id of orderIds) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : current;
    });
  };

  const clearSelection = () => setSelectedOrderIds(new Set());

  const clearFilters = () => {
    clearSelection();
    setSearchInput("");
    navigate({ replace: true, search: {} });
  };

  const setStatus = (value: CasheaStatusFilter) => {
    clearSelection();
    navigate({ search: (prev) => ({ ...prev, status: value === DEFAULT_CASHEA_STATUS_FILTER ? undefined : value }) });
  };

  const setRange = (nextRange: CalendarDateRange) => {
    clearSelection();
    navigate({ search: (prev) => ({ ...prev, from: nextRange.from, to: nextRange.to, cashClose: undefined }) });
  };

  const openOrderSheet = (order: CasheaOrder) => {
    navigate({
      replace: mode === "onlyOrder",
      resetScroll: false,
      search: (prev) => ({ ...prev, orderId: order.id, sheet: undefined }),
    });
  };

  const setOrderSheetOpen = (isOpen: boolean) => {
    if (!isOpen && search.orderId) {
      return navigate({
        replace: true,
        resetScroll: false,
        search: (prev) =>
          mode === "onlyOrder"
            ? { ...prev, sheet: "closed" }
            : { ...prev, orderId: undefined, onlyOrder: undefined, sheet: undefined },
      });
    }
  };

  return {
    mode,
    onlyOrder: mode === "onlyOrder",
    searchOrderId: search.orderId,
    isOrderSheetOpen,
    status,
    from: search.from,
    to: search.to,
    statusCounts,
    pendingSummary,
    isPendingSummaryLoading,
    isPendingSummaryError,
    totalSalesUsd,
    visibleOrders,
    tableQuery,
    tableError,
    emptyMessage: getEmptyMessage(mode, filter, hasRange, deferredSearch),
    orderQuery,
    sheetOrder,
    searchInput,
    setSearchInput,
    selectedOrderIds,
    selectedOrders,
    selectOrders,
    deselectOrderIds,
    clearSelection,
    clearFilters,
    setStatus,
    setRange,
    openOrderSheet,
    setOrderSheetOpen,
  };
}
