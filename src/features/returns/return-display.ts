import type { DeliveryKind, ReturnItemOriginTransaction, ReturnWithRelations } from "@/types";
import {
  type CashActionLabel,
  getCasheaCashActions,
  getCasheaCashDelta,
  getCasheaReceivableUsd,
} from "@/features/cashea";
import { convertUsdToVes, fromCents, sumAmounts, toCents } from "@/utils/money";

export const returnTypeLabels = {
  exchange: { singular: "Cambio", plural: "Cambios" },
  refund: { singular: "Devolución", plural: "Devoluciones" },
} satisfies Record<ReturnWithRelations["type"], { singular: string; plural: string }>;

export const deliveryKindLabels = {
  sale: "Venta",
  exchange: "Cambio",
  legacy_sale: "Venta heredada",
} satisfies Record<DeliveryKind, string>;

export function getOriginDeliveryKind(
  origin: Pick<ReturnItemOriginTransaction, "sale_id" | "return_id">,
): DeliveryKind {
  if (origin.sale_id) return "sale";
  if (origin.return_id) return "exchange";
  return "legacy_sale";
}

export function getReturnLinkedOrigins(record: Pick<ReturnWithRelations, "origin_sale" | "return_items">) {
  const sales = new Map<string, { id: string; date: string }>();
  const exchanges = new Map<string, { id: string; date: string }>();

  if (record.origin_sale) {
    sales.set(record.origin_sale.id, { id: record.origin_sale.id, date: record.origin_sale.date });
  }

  for (const item of record.return_items) {
    const origin = item.origin_transaction;
    if (!origin) continue;
    if (origin.sale_id && !sales.has(origin.sale_id)) {
      sales.set(origin.sale_id, { id: origin.sale_id, date: origin.date });
    }
    if (origin.return_id && !exchanges.has(origin.return_id)) {
      exchanges.set(origin.return_id, { id: origin.return_id, date: origin.date });
    }
  }

  return {
    sales: [...sales.values()],
    exchanges: [...exchanges.values()],
  };
}

export function hasReturnableExchangeDeliveries(
  record: Pick<ReturnWithRelations, "replacement_sale" | "transactions">,
) {
  if (record.replacement_sale) return false;
  return record.transactions.some((tx) => {
    const returnedUnits = (tx.subsequent_return_items ?? []).reduce((sum, item) => sum + item.quantity, 0);
    return tx.quantity > returnedUnits;
  });
}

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
type ReturnMovementSource = Pick<ReturnWithRelations, "return_items" | "transactions"> & {
  replacement_sale?: Pick<NonNullable<ReturnWithRelations["replacement_sale"]>, "transactions"> | null;
};
type ReturnCreditSource = Pick<ReturnWithRelations, "credit_usd" | "credit_ves"> & ReturnMovementSource;

export function isReturnExchange(record: Pick<ReturnWithRelations, "type" | "replacement_sale">) {
  return record.type === "exchange" || record.replacement_sale != null;
}

export function getReturnCasheaBadgeOrder(
  record: Pick<ReturnWithRelations, "origin_cashea_order" | "replacement_sale" | "origin_sale">,
) {
  if (record.origin_cashea_order) {
    return {
      id: record.origin_cashea_order.id,
      order_number: record.origin_cashea_order.order_number,
      status: "voided" as const,
      void_reason: "customer_return" as const,
    };
  }
  if (record.replacement_sale?.cashea_order) {
    return {
      id: record.replacement_sale.cashea_order.id,
      order_number: record.replacement_sale.cashea_order.order_number,
      status: record.replacement_sale.cashea_order.status ?? ("pending" as const),
      void_reason: record.replacement_sale.cashea_order.void_reason ?? null,
    };
  }
  if (record.origin_sale?.cashea_order) {
    return record.origin_sale.cashea_order;
  }
  return null;
}

const cashColors = {
  "Tienda devuelve": "text-destructive",
  "Cliente paga": "text-success",
  "Sin movimiento en caja": "text-foreground",
} as const satisfies Record<CashActionLabel, string>;

export type ReturnOutcome = {
  label: CashActionLabel | "Cambio exacto";
  usd: number;
  ves: number;
  vesAction?: { label: CashActionLabel; className: string };
  className: "text-success" | "text-destructive" | "text-foreground";
};

export function getReturnOutcome(record: ReturnOutcomeSource): ReturnOutcome {
  const order = record.origin_cashea_order;
  if (order) {
    const receivableUsd = getCasheaReceivableUsd(order);
    const rate = order.void_exchange_rate ?? record.exchange_rate;
    const sale = record.replacement_sale;
    const newOrder = sale?.cashea_order;
    const replacementUsd = newOrder?.original_paid_today_usd ?? sale?.total_usd ?? 0;
    const replacementVes = newOrder
      ? convertUsdToVes(newOrder.original_paid_today_usd, newOrder.exchange_rate)
      : (sale?.total_ves ?? 0);
    const usd = getCasheaCashDelta(receivableUsd, record.credit_usd, replacementUsd);
    const ves = getCasheaCashDelta(convertUsdToVes(receivableUsd, rate), record.credit_ves, replacementVes);
    const { cashActionLabel, cashActionLabelVes } = getCasheaCashActions(usd, ves);

    return {
      label: cashActionLabel,
      ...(cashActionLabelVes && {
        vesAction: { label: cashActionLabelVes, className: cashColors[cashActionLabelVes] },
      }),
      usd: Math.abs(usd),
      ves: Math.abs(ves),
      className: cashColors[cashActionLabel],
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

export function getCasheaReturnCredit(record: Pick<ReturnWithRelations, "return_items" | "credit_usd" | "credit_ves">) {
  const itemsCents = record.return_items.reduce(
    (total, item) => ({
      usd: total.usd + toCents(item.price_usd) * item.quantity,
      ves: total.ves + toCents(item.price_ves) * item.quantity,
    }),
    { usd: 0, ves: 0 },
  );
  const adjustmentUsdCents = toCents(record.credit_usd) - itemsCents.usd;

  return {
    items: { usd: fromCents(itemsCents.usd), ves: fromCents(itemsCents.ves) },
    adjustment:
      adjustmentUsdCents === 0
        ? null
        : { usd: fromCents(adjustmentUsdCents), ves: fromCents(toCents(record.credit_ves) - itemsCents.ves) },
  };
}

export function getReturnMovementTotals(record: ReturnMovementSource) {
  const exitTransactions = record.replacement_sale?.transactions?.length
    ? record.replacement_sale.transactions
    : record.transactions;

  return {
    entries: record.return_items.reduce((total, item) => total + item.quantity, 0),
    exits: exitTransactions.reduce((total, transaction) => total + transaction.quantity, 0),
  };
}

export function getReturnPurchaseTotals(record: Pick<ReturnWithRelations, "transactions">) {
  return {
    usd: sumAmounts(record.transactions.map((transaction) => transaction.total_usd ?? 0)),
    ves: sumAmounts(record.transactions.map((transaction) => transaction.total_ves ?? 0)),
  };
}

export function getReturnsSummary(records: readonly ReturnCreditSource[]) {
  const counts = records.reduce(
    (summary, record) => {
      const movements = getReturnMovementTotals(record);

      return {
        operations: summary.operations + 1,
        entries: summary.entries + movements.entries,
        exits: summary.exits + movements.exits,
      };
    },
    { operations: 0, entries: 0, exits: 0 },
  );

  return {
    ...counts,
    creditUsd: sumAmounts(records.map((record) => record.credit_usd)),
    creditVes: sumAmounts(records.map((record) => record.credit_ves)),
  };
}
