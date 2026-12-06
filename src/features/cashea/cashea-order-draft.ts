import type { CasheaOrderInput } from "@/types";
import { fromCents, parseDecimalAmount, toCents, type ParsedDecimalAmount } from "@/utils/money";
import { getCasheaReceivableUsd } from "./cashea-receivables";

/** Los datos de una Orden Cashea tal como los escribe el cajero. */
export type CasheaOrderDraft = {
  orderNumber: string;
  invoiceNumber: string;
  totalUsd: string;
  paidTodayUsd: string;
  financedUsd: string;
  couponUsd: string;
  initialCouponUsd: string;
};

export type CasheaOrderDraftField = keyof CasheaOrderDraft;

export const EMPTY_CASHEA_ORDER_DRAFT: CasheaOrderDraft = {
  orderNumber: "",
  invoiceNumber: "",
  totalUsd: "",
  paidTodayUsd: "",
  financedUsd: "",
  couponUsd: "",
  initialCouponUsd: "",
};

export const formatDraftAmount = (usd: number) => usd.toFixed(2);

export function toCasheaOrderDraft(order: CasheaOrderInput): CasheaOrderDraft {
  return {
    orderNumber: order.order_number,
    invoiceNumber: order.invoice_number,
    totalUsd: formatDraftAmount(order.total_usd),
    paidTodayUsd: formatDraftAmount(order.paid_today_usd),
    financedUsd: formatDraftAmount(order.financed_usd),
    couponUsd: order.coupon_usd ? formatDraftAmount(order.coupon_usd) : "",
    initialCouponUsd: order.coupon_usd ? formatDraftAmount(order.initial_coupon_usd ?? 0) : "",
  };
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
  /** Total de la orden interpretado, cuando es un monto válido. */
  orderTotalUsd: number | null;
  /** Suma de la Inicial, el cupón de cuota inicial y el Monto financiado, cuando son válidos. */
  sumUsd: number | null;
  /** Suma menos el total de la orden, cuando los tres montos son válidos. */
  sumDifferenceUsd: number | null;
  sumError: string | null;
  /** El total de la orden difiere del total de la venta: el cajero debe confirmarlo, pero no bloquea. */
  saleTotalMismatch: boolean;
  /** La Orden Cashea lista para la RPC; `null` mientras haya algún error. */
  order: CasheaOrderInput | null;
};

const MAX_TEXT_LENGTH = 40;
/** Tolerancia de $0.01, expresada en centavos. */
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

export function parseAmount(
  rawValue: string,
  invalidMessage: string = DRAFT_MESSAGES.invalidAmount,
): ParsedDecimalAmount {
  return parseDecimalAmount(rawValue, {
    required: DRAFT_MESSAGES.required,
    invalid: invalidMessage,
    tooManyDecimals: DRAFT_MESSAGES.tooManyDecimals,
  });
}

function validateText(rawValue: string): string | null {
  const value = rawValue.trim();
  if (value === "") return DRAFT_MESSAGES.required;
  if (value.length > MAX_TEXT_LENGTH) return DRAFT_MESSAGES.textTooLong;
  return null;
}

/**
 * Diferencia financiada en dólares (total − inicial − cupón de cuota inicial) trabajando en centavos.
 * Devuelve `null` si el resultado no cumple el mínimo requerido (`allowZero`).
 */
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

/**
 * Monto financiado que corresponde a un total de la orden, una Inicial y un cupón en cuota inicial:
 * la diferencia, con dos decimales. `null` mientras alguno no sea un monto válido o el resultado sea negativo.
 */
export function calculateFinancedUsd(totalUsd: string, paidTodayUsd: string, initialCouponUsd = ""): string | null {
  const total = parseAmount(totalUsd);
  const paidToday = parseAmount(paidTodayUsd);
  if (!("cents" in total) || !("cents" in paidToday)) return null;

  let initialCoupon = 0;
  if (initialCouponUsd.trim() !== "") {
    const parsed = parseAmount(initialCouponUsd);
    if (!("cents" in parsed)) return null;
    initialCoupon = fromCents(parsed.cents);
  }

  const remaining = calculateRemainingFinancedUsd(fromCents(total.cents), fromCents(paidToday.cents), initialCoupon, {
    allowZero: true,
  });
  return remaining === null ? null : formatDraftAmount(remaining);
}

/**
 * Aplica las reglas de REQ-001 a los datos que escribe el cajero. La RPC repite estas reglas:
 * el formulario no es la autoridad.
 */
export function evaluateCasheaOrderDraft(draft: CasheaOrderDraft, saleTotalUsd: number | null): CasheaOrderEvaluation {
  const fieldErrors: CasheaOrderEvaluation["fieldErrors"] = {};

  const orderNumberError = validateText(draft.orderNumber);
  if (orderNumberError) fieldErrors.orderNumber = orderNumberError;

  const invoiceNumberError = validateText(draft.invoiceNumber);
  if (invoiceNumberError) fieldErrors.invoiceNumber = invoiceNumberError;

  const total = parseAmount(draft.totalUsd);
  const paidToday = parseAmount(draft.paidTodayUsd);
  const financed = parseAmount(draft.financedUsd);
  const rawCoupon = draft.couponUsd.trim();
  const coupon = rawCoupon === "" ? { cents: 0 } : parseAmount(rawCoupon);
  const rawInitialCoupon = draft.initialCouponUsd.trim();
  const hasCoupon = "cents" in coupon && coupon.cents > 0;
  const initialCoupon = rawInitialCoupon === "" && !hasCoupon ? { cents: 0 } : parseAmount(rawInitialCoupon);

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
  else if (
    saleTotalCents !== null &&
    toCents(
      getCasheaReceivableUsd({
        financed_usd: fromCents(financed.cents),
        initial_coupon_usd: fromCents(initialCouponCents ?? 0),
      }),
    ) > saleTotalCents
  ) {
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
    saleTotalCents !== null && "cents" in total && Math.abs(total.cents - saleTotalCents) > TOLERANCE_CENTS;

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

export type CasheaOrderNoticeKind = "hidden-coupon-error" | "sum-error" | "sale-total-mismatch" | null;

export function getCasheaOrderNoticeKind(
  context: { couponUsd: number | null; saleTotalUsd: number | null },
  evaluation: CasheaOrderEvaluation,
  hasCouponField: boolean,
): CasheaOrderNoticeKind {
  const { fieldErrors, sumError, sumDifferenceUsd, saleTotalMismatch, orderTotalUsd } = evaluation;
  if (!hasCouponField && fieldErrors.couponUsd && context.couponUsd !== null) {
    return "hidden-coupon-error";
  }
  if (sumError && sumDifferenceUsd !== null) {
    return "sum-error";
  }
  if (saleTotalMismatch && orderTotalUsd !== null && context.saleTotalUsd !== null) {
    return "sale-total-mismatch";
  }
  return null;
}
