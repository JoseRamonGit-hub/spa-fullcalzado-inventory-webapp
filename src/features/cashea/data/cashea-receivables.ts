import { adjustmentLabels, signedAdjustment } from "../reconciliation/cashea-report-adjustments";
import type {
  CasheaAdjustmentKey,
  CasheaDepositAudit,
  CasheaOrder,
  CasheaOrderAdjustmentAudit,
  CasheaOrderDetail,
  CasheaReceivableSummary,
} from "@/types";
import { formatCurrencyUSD, formatDateForBackend } from "@/utils/formatters";
import { fromCents, toCents } from "@/utils/money";
import { casheaVoidReasonLabels } from "./cashea-constants";

export function getCasheaSaleTimestamp(
  order: Pick<CasheaOrder, "sale_id" | "sale_date" | "created_at" | "attached_at">,
) {
  const hasOnlyImportTime = order.sale_id === null && (!order.attached_at || order.created_at === order.attached_at);
  if (hasOnlyImportTime) return null;
  return formatDateForBackend(order.created_at) === order.sale_date ? order.created_at : null;
}

export function getCasheaOrderPlanUsd(order: Pick<CasheaOrder, "total_usd" | "coupon_usd">): number {
  return fromCents(toCents(order.total_usd) - toCents(order.coupon_usd));
}

export function getCasheaReceivableUsd(order: { financed_usd: number; initial_coupon_usd?: number }): number {
  return fromCents(toCents(order.financed_usd) + toCents(order.initial_coupon_usd ?? 0));
}

/**
 * Picks the relevant Cashea order for an operation: prefers an active order,
 * falls back to an order voided by `customer_return`, and ignores `registration_error`.
 */
export function getRelevantCasheaOrder<T extends Pick<CasheaOrder, "status" | "void_reason">>(
  orders?: readonly T[] | null,
): T | null {
  if (!orders?.length) return null;
  return (
    orders.find((order) => order.status !== "voided") ??
    orders.find((order) => order.void_reason === "customer_return") ??
    null
  );
}

export function getCasheaDeductionsUsd(
  order: Pick<CasheaOrder, "financed_usd" | "expected_net_usd"> & { initial_coupon_usd?: number },
): number {
  return fromCents(toCents(getCasheaReceivableUsd(order)) - toCents(order.expected_net_usd));
}

export function formatCasheaDeductionUsd(amount: number): string {
  return formatCurrencyUSD(-amount || 0);
}

export function formatSignedDiscrepancyUsd(amount: number): string {
  return amount > 0 ? `+${formatCurrencyUSD(amount)}` : formatCurrencyUSD(amount);
}

export function getCasheaServicesTotalUsd(
  source:
    | { service_fee_usd: number; iva_usd: number; islr_usd: number }
    | { deductionsUsd: number; advanceDiscountUsd: number },
): number {
  if ("service_fee_usd" in source) {
    return fromCents(toCents(source.service_fee_usd) + toCents(source.iva_usd) - toCents(source.islr_usd));
  }
  return fromCents(toCents(source.deductionsUsd) - toCents(source.advanceDiscountUsd));
}

function roundPctCents(baseCents: number, pct: number): number {
  const basisPoints = Math.round(pct * 100);
  const numerator = baseCents * basisPoints;
  const sign = numerator < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(numerator) + 5_000) / 10_000);
}

type CasheaOrdersTotals = {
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
  | "paid_today_usd"
  | "financed_usd"
  | "initial_coupon_usd"
  | "service_fee_pct"
  | "advance_fee_pct"
  | "iva_pct"
  | "islr_pct"
  | "advance_discount_usd"
  | "expected_net_usd"
>;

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
    const orderTotalCents = toCents(order.total_usd);
    const orderPaidTodayCents = toCents(order.paid_today_usd);
    const orderFinancedCents = toCents(order.financed_usd);
    const orderInitialCouponCents = toCents(order.initial_coupon_usd);

    totalCents += orderTotalCents;
    paidTodayCents += orderPaidTodayCents;
    financedCents += orderFinancedCents;
    initialCouponCents += orderInitialCouponCents;

    if (order.iva_pct == null || order.islr_pct == null) {
      const orderExpectedNetCents = toCents(order.expected_net_usd);
      const orderAdvanceDiscountCents = toCents(order.advance_discount_usd);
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
    totalUsd: fromCents(totalCents),
    paidTodayUsd: fromCents(paidTodayCents),
    financedUsd: fromCents(financedCents),
    initialCouponUsd: fromCents(initialCouponCents),
    serviceFeeUsd: fromCents(serviceFeeCents),
    ivaUsd: fromCents(ivaCents),
    islrUsd: fromCents(islrCents),
    advanceDiscountUsd: fromCents(advanceDiscountCents),
    expectedNetUsd: fromCents(expectedNetCents),
  };
}

export function summarizePendingCasheaOrders(
  orders: readonly (SummableCasheaOrder & Partial<Pick<CasheaOrder, "sale_date">>)[],
): CasheaReceivableSummary {
  const pending = orders.filter((order) => order.status === "pending");
  const totals = sumCasheaOrders(pending);
  let oldestSaleDate: string | null = null;

  for (const order of pending) {
    if (order.sale_date && (oldestSaleDate == null || order.sale_date < oldestSaleDate)) {
      oldestSaleDate = order.sale_date;
    }
  }

  return {
    orders_count: totals.count,
    total_usd: totals.totalUsd,
    paid_today_usd: totals.paidTodayUsd,
    financed_usd: totals.financedUsd,
    initial_coupon_usd: totals.initialCouponUsd,
    receivable_usd: fromCents(toCents(totals.financedUsd) + toCents(totals.initialCouponUsd)),
    service_fee_usd: totals.serviceFeeUsd,
    iva_usd: totals.ivaUsd,
    islr_usd: totals.islrUsd,
    advance_discount_usd: totals.advanceDiscountUsd,
    expected_net_usd: totals.expectedNetUsd,
    oldest_sale_date: oldestSaleDate,
  };
}

type CasheaOrderAmountRow = { label: string; value: string; isComponent?: boolean };

export type CasheaOrderAmounts = Pick<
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

export function getCasheaOrderAmountRows(order: CasheaOrderAmounts): CasheaOrderAmountRow[] {
  const deductions = getCasheaDeductionsUsd(order);
  const breakdown: CasheaOrderAmountRow[] = [];
  if (order.iva_pct != null && order.islr_pct != null) {
    const services = getCasheaServicesTotalUsd({
      deductionsUsd: deductions,
      advanceDiscountUsd: order.advance_discount_usd,
    });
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
    { label: "Total de deducciones", value: formatCasheaDeductionUsd(deductions) },
    ...breakdown,
    ...(order.initial_coupon_usd > 0
      ? [{ label: "Cupón de cuota inicial", value: formatCurrencyUSD(order.initial_coupon_usd) }]
      : []),
  ];
}

type CasheaOrderHistoryEvent = {
  id: string;
  label: string;
  date: string;
  actor?: string | null;
  note?: string | null;
};

export function formatCasheaOrderNumber(value: string): string {
  return `#${value.replace(/^#+/, "")}`;
}

function formatCasheaAdjustmentChanges(adjustment: CasheaOrderAdjustmentAudit): string[] {
  const changes: string[] = [];

  if (adjustment.previous_order_number !== adjustment.new_order_number) {
    changes.push(
      `Orden ${formatCasheaOrderNumber(adjustment.previous_order_number)} → ${formatCasheaOrderNumber(adjustment.new_order_number)}`,
    );
  }
  if (adjustment.previous_invoice_number !== adjustment.new_invoice_number) {
    changes.push(`Factura ${adjustment.previous_invoice_number} → ${adjustment.new_invoice_number}`);
  }
  if (adjustment.previous_total_usd !== adjustment.new_total_usd) {
    changes.push(
      `Total ${formatCurrencyUSD(adjustment.previous_total_usd)} → ${formatCurrencyUSD(adjustment.new_total_usd)}`,
    );
  }
  if (adjustment.previous_paid_today_usd !== adjustment.new_paid_today_usd) {
    changes.push(
      `Inicial ${formatCurrencyUSD(adjustment.previous_paid_today_usd)} → ${formatCurrencyUSD(adjustment.new_paid_today_usd)}`,
    );
  }
  if (adjustment.previous_financed_usd !== adjustment.new_financed_usd) {
    changes.push(
      `Monto financiado ${formatCurrencyUSD(adjustment.previous_financed_usd)} → ${formatCurrencyUSD(adjustment.new_financed_usd)}`,
    );
  }
  const prevCoupon = adjustment.previous_coupon_usd ?? 0;
  const nextCoupon = adjustment.new_coupon_usd ?? 0;
  if (prevCoupon !== nextCoupon) {
    changes.push(`Cupón ${formatCurrencyUSD(prevCoupon)} → ${formatCurrencyUSD(nextCoupon)}`);
  }
  const prevInitialCoupon = adjustment.previous_initial_coupon_usd ?? 0;
  const nextInitialCoupon = adjustment.new_initial_coupon_usd ?? 0;
  if (prevInitialCoupon !== nextInitialCoupon) {
    changes.push(
      `Cupón de cuota inicial ${formatCurrencyUSD(prevInitialCoupon)} → ${formatCurrencyUSD(nextInitialCoupon)}`,
    );
  }

  return changes;
}

function collectionEvent(
  depositId: string,
  collectedAt: string,
  deposit?: CasheaDepositAudit | null,
): CasheaOrderHistoryEvent {
  const event: CasheaOrderHistoryEvent = {
    id: `collection-${depositId}`,
    label: "Cobrada en un Depósito Cashea",
    date: collectedAt,
  };
  const adjustments = deposit?.report_adjustments;
  if (
    !adjustments ||
    typeof adjustments !== "object" ||
    Array.isArray(adjustments) ||
    deposit.original_net_usd == null ||
    deposit.expected_net_usd == null
  )
    return event;
  const details = Object.entries(adjustments).flatMap(([key, amount]) =>
    typeof amount === "number" && Object.hasOwn(adjustmentLabels, key)
      ? [`${adjustmentLabels[key as CasheaAdjustmentKey]} ${signedAdjustment(amount)}`]
      : [],
  );
  event.note = [
    `Neto original del depósito ${formatCurrencyUSD(deposit.original_net_usd)}`,
    ...details,
    `Neto ajustado ${formatCurrencyUSD(deposit.expected_net_usd)}`,
    deposit.operator?.fullname && `Aceptado por ${deposit.operator.fullname}`,
    deposit.adjustment_note,
  ]
    .filter(Boolean)
    .join(" · ");
  return event;
}

export function getCasheaOrderHistoryEvents(order: CasheaOrderDetail): CasheaOrderHistoryEvent[] {
  const events: CasheaOrderHistoryEvent[] = [];

  if (order.voided_at) {
    const reason = order.void_reason && casheaVoidReasonLabels[order.void_reason];
    events.push({
      id: "voided",
      label: reason ? `Anulada · ${reason}` : "Anulada",
      date: order.voided_at,
      actor: order.void_operator?.fullname ?? null,
      note: order.void_note,
    });
  }

  if (order.deposit_id && order.collected_at) {
    events.push(collectionEvent(order.deposit_id, order.collected_at, order.deposit));
  }

  for (const { deposit_id, collected_at, deposit } of order.activity?.depositReversals ?? []) {
    if (deposit?.reverted_at) {
      events.push({
        id: `reversal-${deposit_id}`,
        label: "Depósito Cashea revertido",
        date: deposit.reverted_at,
        note: deposit.revert_note,
      });
    }
    events.push(collectionEvent(deposit_id, collected_at, deposit));
  }

  for (const adjustment of order.activity?.adjustments ?? []) {
    const changes = formatCasheaAdjustmentChanges(adjustment);
    const note = changes.length > 0 ? `${changes.join(" · ")}\n${adjustment.note}` : adjustment.note;
    events.push({
      id: `adjustment-${adjustment.id}`,
      label: "Orden ajustada",
      date: adjustment.created_at,
      actor: adjustment.operator?.fullname ?? null,
      note,
    });
  }

  if (order.sale_id === null) {
    events.push({
      id: "imported",
      label: "Orden importada en la reconstrucción histórica",
      date: order.attached_at ?? order.created_at,
    });
  } else if (order.attached_at) {
    events.push({ id: "attached", label: "Orden asociada desde Ventas", date: order.attached_at });
    events.push({ id: "registered", label: "Venta registrada", date: order.created_at });
  } else {
    events.push({ id: "registered", label: "Orden registrada", date: order.created_at });
  }

  return events.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
