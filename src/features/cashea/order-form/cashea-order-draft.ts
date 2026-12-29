import type { CasheaOrderInput } from "@/types";
import { fromCents, hasAtMostDecimals, toCents } from "@/utils/money";

export type CasheaOrderDraft = {
  orderNumber: string;
  invoiceNumber: string;
  totalUsd: number | null;
  paidTodayUsd: number | null;
  financedUsd: number | null;
  couponUsd: number | null;
  initialCouponUsd: number | null;
};

export type CasheaOrderDraftField = keyof CasheaOrderDraft;

export const EMPTY_CASHEA_ORDER_DRAFT: CasheaOrderDraft = {
  orderNumber: "",
  invoiceNumber: "",
  totalUsd: null,
  paidTodayUsd: null,
  financedUsd: null,
  couponUsd: null,
  initialCouponUsd: null,
};

export function toCasheaOrderDraft(order: CasheaOrderInput): CasheaOrderDraft {
  return {
    orderNumber: order.order_number,
    invoiceNumber: order.invoice_number,
    totalUsd: order.total_usd,
    paidTodayUsd: order.paid_today_usd,
    financedUsd: order.financed_usd,
    couponUsd: order.coupon_usd ? order.coupon_usd : null,
    initialCouponUsd: order.coupon_usd ? (order.initial_coupon_usd ?? 0) : null,
  };
}

export function getCasheaOrderSignatureParts(order: CasheaOrderInput) {
  return [
    order.order_number,
    order.invoice_number,
    order.total_usd,
    order.paid_today_usd,
    order.financed_usd,
    order.coupon_usd ?? 0,
    order.initial_coupon_usd ?? 0,
  ] as const;
}

export function isSameCasheaOrder(order: CasheaOrderInput, other: CasheaOrderInput) {
  return (
    (order.coupon_usd ?? 0) === (other.coupon_usd ?? 0) &&
    (order.initial_coupon_usd ?? 0) === (other.initial_coupon_usd ?? 0) &&
    order.order_number === other.order_number &&
    order.invoice_number === other.invoice_number &&
    order.total_usd === other.total_usd &&
    order.paid_today_usd === other.paid_today_usd &&
    order.financed_usd === other.financed_usd
  );
}

type CasheaOrderEvaluation = {
  fieldErrors: Partial<Record<CasheaOrderDraftField, string>>;
  orderTotalUsd: number | null;
  sumUsd: number | null;
  sumDifferenceUsd: number | null;
  sumError: string | null;
  saleTotalMismatch: boolean;
  order: CasheaOrderInput | null;
};

const MAX_TEXT_LENGTH = 40;
const TOLERANCE_CENTS = 1;

export const DRAFT_MESSAGES = {
  required: "Campo obligatorio",
  textTooLong: `Máximo ${MAX_TEXT_LENGTH} caracteres`,
  invalidAmount: "Monto inválido",
  tooManyDecimals: "Máximo dos decimales",
  mustBePositive: "Debe ser mayor a 0",
  mustNotBeNegative: "No puede ser negativa",
  couponMustNotBeNegative: "No puede ser negativo",
  couponExceedsTotal: "No puede superar el total de la orden",
  initialCouponExceedsCoupon: "No puede superar el cupón",
  financedExceedsSale: "No puede superar el total de la venta",
  receivableExceedsSale: "Con el cupón, supera el total de la venta",
  sumMismatch: "Inicial + Monto financiado no cuadra con el total",
  sumWithCouponMismatch: "Inicial + Cupón de cuota inicial + Monto financiado no cuadra con el total",
} as const;

export function parseAmountCents(value: number | null): { cents: number } | { error: string } {
  if (value === null) return { error: DRAFT_MESSAGES.required };
  if (!Number.isFinite(value)) return { error: DRAFT_MESSAGES.invalidAmount };
  if (!hasAtMostDecimals(value, 2)) return { error: DRAFT_MESSAGES.tooManyDecimals };
  return { cents: toCents(value) };
}

function validateText(rawValue: string): string | null {
  const value = rawValue.trim();
  if (value === "") return DRAFT_MESSAGES.required;
  if (value.length > MAX_TEXT_LENGTH) return DRAFT_MESSAGES.textTooLong;
  return null;
}

export function calculateInitialCouponUsd(
  planUsd: number | null,
  paidTodayUsd: number | null,
  couponUsd: number | null,
): number | null {
  if (planUsd === null || paidTodayUsd === null || couponUsd === null || couponUsd <= 0) return null;
  const planCents = toCents(planUsd);
  const paidCents = toCents(paidTodayUsd);
  const couponCents = toCents(couponUsd);
  if (planCents <= 0 || paidCents <= 0) return 0;
  return fromCents(Math.min(couponCents, Math.round((couponCents * paidCents) / planCents)));
}

export function calculateInitialCouponFromDraft({
  couponUsd,
  paidTodayUsd,
  totalUsd,
}: CasheaOrderDraft): number | null {
  const coupon = parseAmountCents(couponUsd);
  const paid = parseAmountCents(paidTodayUsd);
  const total = parseAmountCents(totalUsd);
  if (!("cents" in coupon) || !("cents" in paid) || !("cents" in total)) return null;

  return calculateInitialCouponUsd(
    fromCents(total.cents - coupon.cents),
    fromCents(paid.cents),
    fromCents(coupon.cents),
  );
}

export function calculateRemainingFinancedUsd(
  totalUsd: number | null,
  paidTodayUsd: number | null,
  initialCouponUsd = 0,
  { allowZero = false } = {},
): number | null {
  if (totalUsd === null || paidTodayUsd === null || paidTodayUsd < 0 || initialCouponUsd < 0) return null;

  const financedCents = toCents(totalUsd) - toCents(paidTodayUsd) - toCents(initialCouponUsd);
  const minimumCents = allowZero ? 0 : 1;
  return financedCents >= minimumCents ? fromCents(financedCents) : null;
}

export function calculateFinancedUsd(
  totalUsd: number | null,
  paidTodayUsd: number | null,
  initialCouponUsd: number | null = null,
): number | null {
  const total = parseAmountCents(totalUsd);
  const paidToday = parseAmountCents(paidTodayUsd);
  if (!("cents" in total) || !("cents" in paidToday)) return null;

  let initialCoupon = 0;
  if (initialCouponUsd !== null) {
    const parsed = parseAmountCents(initialCouponUsd);
    if (!("cents" in parsed)) return null;
    initialCoupon = fromCents(parsed.cents);
  }

  return calculateRemainingFinancedUsd(fromCents(total.cents), fromCents(paidToday.cents), initialCoupon, {
    allowZero: true,
  });
}

type EvaluateCasheaOrderDraftOptions = {
  saleTotalToleranceCents?: number;
};

export function evaluateCasheaOrderDraft(
  draft: CasheaOrderDraft,
  saleTotalUsd: number | null,
  options: EvaluateCasheaOrderDraftOptions = {},
): CasheaOrderEvaluation {
  const saleTotalToleranceCents = options.saleTotalToleranceCents ?? TOLERANCE_CENTS;
  const fieldErrors: CasheaOrderEvaluation["fieldErrors"] = {};

  const orderNumberError = validateText(draft.orderNumber);
  if (orderNumberError) fieldErrors.orderNumber = orderNumberError;

  const invoiceNumberError = validateText(draft.invoiceNumber);
  if (invoiceNumberError) fieldErrors.invoiceNumber = invoiceNumberError;

  const total = parseAmountCents(draft.totalUsd);
  const paidToday = parseAmountCents(draft.paidTodayUsd);
  const financed = parseAmountCents(draft.financedUsd);
  const coupon = draft.couponUsd === null ? { cents: 0 } : parseAmountCents(draft.couponUsd);
  const hasCoupon = "cents" in coupon && coupon.cents > 0;
  const initialCoupon =
    draft.initialCouponUsd === null && !hasCoupon ? { cents: 0 } : parseAmountCents(draft.initialCouponUsd);

  if ("error" in total) fieldErrors.totalUsd = total.error;
  else if (total.cents <= 0) fieldErrors.totalUsd = DRAFT_MESSAGES.mustBePositive;

  if ("error" in paidToday) fieldErrors.paidTodayUsd = paidToday.error;
  else if (paidToday.cents < 0) fieldErrors.paidTodayUsd = DRAFT_MESSAGES.mustNotBeNegative;

  if ("error" in coupon) fieldErrors.couponUsd = coupon.error;
  else if (coupon.cents < 0) fieldErrors.couponUsd = DRAFT_MESSAGES.couponMustNotBeNegative;
  else if (hasCoupon && "cents" in total && coupon.cents > total.cents)
    fieldErrors.couponUsd = DRAFT_MESSAGES.couponExceedsTotal;

  if ("error" in initialCoupon) fieldErrors.initialCouponUsd = initialCoupon.error;
  else if (initialCoupon.cents < 0) fieldErrors.initialCouponUsd = DRAFT_MESSAGES.couponMustNotBeNegative;
  else if ("cents" in coupon && initialCoupon.cents > coupon.cents)
    fieldErrors.initialCouponUsd = DRAFT_MESSAGES.initialCouponExceedsCoupon;

  const initialCouponCents = "cents" in initialCoupon ? initialCoupon.cents : null;
  const saleTotalCents = saleTotalUsd === null ? null : toCents(saleTotalUsd);
  if ("error" in financed) fieldErrors.financedUsd = financed.error;
  else if (financed.cents <= 0) fieldErrors.financedUsd = DRAFT_MESSAGES.mustBePositive;
  else if (saleTotalCents !== null && financed.cents + (initialCouponCents ?? 0) > saleTotalCents) {
    fieldErrors.financedUsd =
      (initialCouponCents ?? 0) > 0 ? DRAFT_MESSAGES.receivableExceedsSale : DRAFT_MESSAGES.financedExceedsSale;
  }

  const sumCents =
    "cents" in paidToday && "cents" in financed && initialCouponCents !== null
      ? paidToday.cents + initialCouponCents + financed.cents
      : null;
  const sumDifferenceCents = sumCents !== null && "cents" in total ? sumCents - total.cents : null;
  const sumError =
    sumDifferenceCents !== null && Math.abs(sumDifferenceCents) > TOLERANCE_CENTS
      ? (initialCouponCents ?? 0) > 0
        ? DRAFT_MESSAGES.sumWithCouponMismatch
        : DRAFT_MESSAGES.sumMismatch
      : null;

  const saleTotalMismatch =
    saleTotalCents !== null && "cents" in total && Math.abs(total.cents - saleTotalCents) > saleTotalToleranceCents;

  const isValid = Object.keys(fieldErrors).length === 0 && sumError === null;
  const order =
    isValid &&
    "cents" in total &&
    "cents" in paidToday &&
    "cents" in financed &&
    "cents" in coupon &&
    initialCouponCents !== null
      ? {
          order_number: draft.orderNumber.trim(),
          invoice_number: draft.invoiceNumber.trim(),
          total_usd: fromCents(total.cents),
          paid_today_usd: fromCents(paidToday.cents),
          financed_usd: fromCents(financed.cents),
          ...(coupon.cents > 0 && {
            coupon_usd: fromCents(coupon.cents),
            initial_coupon_usd: fromCents(initialCouponCents),
          }),
        }
      : null;

  return {
    fieldErrors,
    orderTotalUsd: "cents" in total && !fieldErrors.totalUsd ? fromCents(total.cents) : null,
    sumUsd: sumCents === null ? null : fromCents(sumCents),
    sumDifferenceUsd: sumDifferenceCents === null ? null : fromCents(sumDifferenceCents),
    sumError,
    saleTotalMismatch,
    order,
  };
}

export type CasheaOrderNotice =
  | { kind: "hidden-coupon-error"; couponUsd: number }
  | { kind: "sum-error"; differenceUsd: number; hasCoupon: boolean }
  | { kind: "sale-total-mismatch"; orderTotalUsd: number; saleTotalUsd: number; differenceUsd: number };

export function getCasheaOrderNotice(
  context: { couponUsd: number | null; saleTotalUsd: number | null },
  evaluation: CasheaOrderEvaluation,
  hasCouponField: boolean,
): CasheaOrderNotice | null {
  const { fieldErrors, sumError, sumDifferenceUsd, saleTotalMismatch, orderTotalUsd } = evaluation;
  if (!hasCouponField && fieldErrors.couponUsd && context.couponUsd !== null) {
    return { kind: "hidden-coupon-error", couponUsd: context.couponUsd };
  }
  if (sumError && sumDifferenceUsd !== null) {
    return { kind: "sum-error", differenceUsd: sumDifferenceUsd, hasCoupon: context.couponUsd !== null };
  }
  if (saleTotalMismatch && orderTotalUsd !== null && context.saleTotalUsd !== null) {
    return {
      kind: "sale-total-mismatch",
      orderTotalUsd,
      saleTotalUsd: context.saleTotalUsd,
      differenceUsd: fromCents(Math.abs(toCents(orderTotalUsd) - toCents(context.saleTotalUsd))),
    };
  }
  return null;
}
