import type { ReturnWithRelations } from "@/types";
import { getCasheaReceivableUsd } from "@/features/cashea/cashea-receivables";
import { convertUsdToVes, fromCents, toCents } from "@/utils/money";

export const returnTypeLabels = {
  exchange: { singular: "Cambio", plural: "Cambios" },
  refund: { singular: "Devolución", plural: "Devoluciones" },
} satisfies Record<ReturnWithRelations["type"], { singular: string; plural: string }>;

type ReturnOutcomeSource = Pick<
  ReturnWithRelations,
  | "type"
  | "difference_usd"
  | "difference_ves"
  | "credit_usd"
  | "credit_ves"
  | "exchange_rate"
  | "origin_cashea_order"
  | "replacement_sale"
>;
type ReturnMovementSource = Pick<ReturnWithRelations, "return_items" | "transactions">;
type ReturnCreditSource = Pick<ReturnWithRelations, "credit_usd" | "credit_ves"> & ReturnMovementSource;

export type ReturnOutcome = {
  label: "Tienda devuelve" | "Cliente paga" | "Cambio exacto" | "Sin movimiento en caja";
  usd: number;
  ves: number;
  className: "text-success" | "text-destructive" | "text-foreground";
};

export function getReturnOutcome(record: ReturnOutcomeSource): ReturnOutcome {
  const order = record.origin_cashea_order;
  if (order) {
    const receivableUsd = getCasheaReceivableUsd(order);
    const rate = order.void_exchange_rate ?? record.exchange_rate;
    const sale = record.replacement_sale;
    const newOrder = sale?.cashea_order;
    const replacementUsd = newOrder?.paid_today_usd ?? sale?.total_usd ?? 0;
    const replacementVes = newOrder
      ? convertUsdToVes(newOrder.paid_today_usd, newOrder.exchange_rate)
      : (sale?.total_ves ?? 0);
    const usd = fromCents(toCents(receivableUsd) - toCents(record.credit_usd) + toCents(replacementUsd));
    const ves = fromCents(
      toCents(convertUsdToVes(receivableUsd, rate)) - toCents(record.credit_ves) + toCents(replacementVes),
    );
    const direction = Math.sign(usd) || Math.sign(ves);

    return {
      label: direction < 0 ? "Tienda devuelve" : direction > 0 ? "Cliente paga" : "Sin movimiento en caja",
      usd: Math.abs(usd),
      ves: direction < 0 && ves !== 0 ? -ves : ves,
      className: direction < 0 ? "text-destructive" : direction > 0 ? "text-success" : "text-foreground",
    };
  }

  const label =
    record.type === "refund" || record.difference_usd < 0
      ? "Tienda devuelve"
      : record.difference_usd > 0
        ? "Cliente paga"
        : "Cambio exacto";

  return {
    label,
    usd: Math.abs(record.difference_usd),
    ves: Math.abs(record.difference_ves),
    className:
      record.difference_usd > 0 ? "text-success" : record.difference_usd < 0 ? "text-destructive" : "text-foreground",
  };
}

export function getCasheaReturnCredit(
  record: Pick<ReturnWithRelations, "return_items" | "credit_usd" | "credit_ves" | "exchange_rate">,
) {
  const itemsCents = record.return_items.reduce((total, item) => total + toCents(item.price_usd) * item.quantity, 0);
  const usd = fromCents(itemsCents);
  const ves = convertUsdToVes(usd, record.exchange_rate);
  const adjustmentCents = toCents(record.credit_usd) - itemsCents;

  return {
    items: { usd, ves },
    adjustment:
      adjustmentCents === 0
        ? null
        : { usd: fromCents(adjustmentCents), ves: fromCents(toCents(record.credit_ves) - toCents(ves)) },
  };
}

export function getReturnMovementTotals(record: ReturnMovementSource) {
  return {
    entries: record.return_items.reduce((total, item) => total + item.quantity, 0),
    exits: record.transactions.reduce((total, transaction) => total + transaction.quantity, 0),
  };
}

export function getReturnPurchaseTotals(record: Pick<ReturnWithRelations, "transactions">) {
  return record.transactions.reduce(
    (totals, transaction) => ({
      usd: totals.usd + (transaction.total_usd ?? 0),
      ves: totals.ves + (transaction.total_ves ?? 0),
    }),
    { usd: 0, ves: 0 },
  );
}

export function getReturnsSummary(records: readonly ReturnCreditSource[]) {
  return records.reduce(
    (summary, record) => {
      const movements = getReturnMovementTotals(record);

      return {
        operations: summary.operations + 1,
        entries: summary.entries + movements.entries,
        exits: summary.exits + movements.exits,
        creditUsd: summary.creditUsd + record.credit_usd,
        creditVes: summary.creditVes + record.credit_ves,
      };
    },
    { operations: 0, entries: 0, exits: 0, creditUsd: 0, creditVes: 0 },
  );
}
