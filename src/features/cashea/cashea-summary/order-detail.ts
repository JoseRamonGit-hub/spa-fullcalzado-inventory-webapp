import { fromCents, toCents } from "@/utils/money";
import { readInvoiceNumber, readPanelAmount, type CasheaParseResult } from "./values";

const ORDER_HEADING = /^detalle de orden\s*#\s*(\d+)$/i;
const PAYMENT_PLAN_HEADING = /^plan de pago de(?:\s+(.+))?$/i;
const SALE_CHANNEL_HEADING = /^canal de venta$/i;

/** Vista «Detalle de orden» con línea de entrega, plan de pago y bloque de datos de la venta. */
export function readOrderDetail(lines: readonly string[]): CasheaParseResult | null {
  const orderNumber = lines.find((line) => ORDER_HEADING.test(line))?.match(ORDER_HEADING)?.[1] ?? null;
  const planStart = lines.findIndex((line) => PAYMENT_PLAN_HEADING.test(line));
  const saleInfoStart = lines.findIndex((line) => SALE_CHANNEL_HEADING.test(line));
  const hasDeliverySection = lines.some((line) => /^entrega del producto$/i.test(line));
  if (planStart === -1 && !(orderNumber && (saleInfoStart !== -1 || hasDeliverySection))) return null;

  const planHeading = lines[planStart]?.match(PAYMENT_PLAN_HEADING);
  const invoiceStart = saleInfoStart === -1 ? planStart : saleInfoStart;
  const planUsd = readPanelAmount(planHeading?.[1] ?? "");
  const buyerStart = lines.findIndex((line, index) => index > invoiceStart && /^datos de comprador$/i.test(line));
  const saleInfo = lines.slice(invoiceStart + 1, buyerStart === -1 ? undefined : buyerStart);
  const couponUsd = invoiceStart === -1 ? null : readCoupon(saleInfo);
  const totalUsd = planUsd === null ? null : fromCents(toCents(planUsd) + toCents(couponUsd ?? 0));
  const paidTodayUsd = planHeading ? readInitialPayment(lines.slice(planStart + 1)) : null;
  const initialCouponUsd = calculateInitialCouponUsd(planUsd, paidTodayUsd, couponUsd);
  return {
    ...(couponUsd !== null && { coupon: { amountUsd: couponUsd, planUsd, initialAmountUsd: initialCouponUsd } }),
    orderNumber,
    totalUsd,
    paidTodayUsd,
    financedUsd: null,
    invoiceNumber: invoiceStart === -1 ? null : readSaleInvoice(saleInfo),
  };
}

/** Parte del cupón que Cashea aplica a la cuota inicial (proporcional al plan del cliente) y reembolsa sin 4% de adelanto. */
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

function readCoupon(lines: readonly string[]): number | null {
  for (const [index, line] of lines.entries()) {
    if (!/^beneficio aplicado$/i.test(line)) continue;
    const amount = /^[-−]\s*(\$.*)$/.exec(lines[index + 1] ?? "");
    if (amount && /^descuento aplicado$/i.test(lines[index + 2] ?? "")) return readPanelAmount(amount[1]);
  }
  return null;
}

function readInitialPayment(plan: readonly string[]): number | null {
  const paymentIndex = /^qr$/i.test(plan[0] ?? "") ? 1 : 0;
  if (!/^pagada$/i.test(plan[paymentIndex] ?? "")) return null;

  // Si el primer pago está incompleto, su fecha o la siguiente cuota ocupan el lugar del importe.
  const nextLine = plan[paymentIndex + 1] ?? "";
  const amount = /^por /i.test(nextLine) ? (plan[paymentIndex + 2] ?? "") : nextLine;
  return amount.startsWith("$") ? readPanelAmount(amount, { allowZero: true }) : null;
}

function readSaleInvoice(lines: readonly string[]): string | null {
  for (const [index, line] of lines.entries()) {
    const label = /^factura(?:\s*:\s*|\s+|$)(.*)$/i.exec(line);
    if (!label) continue;

    // Lee el valor completo: un día seguido por mes y año en la línea de entrega no es una factura.
    const invoice = readInvoiceNumber(label[1] || lines[index + 1] || "");
    if (invoice !== null) return invoice;
  }
  return null;
}
