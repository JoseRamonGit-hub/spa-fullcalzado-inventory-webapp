import { fromCents, toCents } from "@/utils/money";

export type CasheaReturnCashDirection = "refund_to_customer" | "collect_from_customer" | "even";
export type CashActionLabel = "Tienda devuelve" | "Cliente paga" | "Sin movimiento en caja";

export function getCasheaCashDelta(voidedReceivable: number, credit: number, newCash: number) {
  return fromCents(toCents(voidedReceivable) - toCents(credit) + toCents(newCash));
}

function getCashPresentation(cashDeltaSign: number): {
  cashDirection: CasheaReturnCashDirection;
  cashActionLabel: CashActionLabel;
} {
  if (cashDeltaSign < 0) {
    return { cashDirection: "refund_to_customer", cashActionLabel: "Tienda devuelve" };
  }
  if (cashDeltaSign > 0) {
    return { cashDirection: "collect_from_customer", cashActionLabel: "Cliente paga" };
  }
  return { cashDirection: "even", cashActionLabel: "Sin movimiento en caja" };
}

export function getCasheaCashActions(usd: number, ves: number | null) {
  const vesSign = Math.sign(ves ?? 0);
  const direction = Math.sign(usd) || vesSign;
  return {
    ...getCashPresentation(direction),
    cashActionLabelVes: direction * vesSign < 0 ? getCashPresentation(vesSign).cashActionLabel : null,
  };
}
