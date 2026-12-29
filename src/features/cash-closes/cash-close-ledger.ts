import { getCasheaReceivableUsd } from "@/features/cashea";
import type {
  CashClose,
  CashCloseSummary,
  CashCloseWithRelations,
  CasheaCollectionStatus,
  CasheaOrder,
  UnclosedCashCloseDay,
  Return,
  Transaction,
} from "@/types";
import { shiftCalendarDate } from "@/utils/formatters";
import { calculateCasheaVesBreakdown, convertUsdToVes, roundCents } from "@/utils/money";

export type Money = { usd: number; ves: number };

export function formatLedgerAmount(value: number, format: (amount: number) => string, showPlus: boolean) {
  const sign = value < 0 ? "−" : value > 0 && showPlus ? "+" : "";
  return sign + format(Math.abs(value));
}

export type CashCloseFigures = {
  billedOperations: number;
  hasExactOperationCount: boolean;
  units: number;
  returnsCount: number;
  billed: Money;
  returnsCredit: Money;
  casheaReceivable: Money;
  casheaVoidedReturn: Money;
  produced: Money;
};

type LedgerReturn = Pick<Return, "type" | "credit_usd" | "credit_ves"> & {
  transactions: Pick<Transaction, "quantity" | "total_usd" | "total_ves">[];
};

type ExchangeBreakdown = { count: number; units: number; delivered: Money; credit: Money };
type LedgerCasheaOrder = Pick<CasheaOrder, "sale_id" | "paid_today_usd" | "financed_usd" | "exchange_rate"> & {
  attached_at?: string | null;
  preserves_sale_billed_total?: boolean;
  total_usd?: number;
  initial_coupon_usd?: number;
  paid_today_ves?: number;
  receivable_ves?: number;
  sale_total_usd?: number | null;
  sale_total_ves?: number | null;
  sale: { transactions: LedgerReturn["transactions"] } | null;
};

type CasheaBreakdown = { count: number; units: number; billed: Money; initial: Money };
export type LedgerLineId = "sales" | "sales-and-exchanges" | "exchanges" | "returns" | "cashea";

export type LedgerDetail = {
  label: string;
  amount: Money;
  reference?: boolean;
  help?: string;
};

export type LedgerMovement =
  | { kind: "cashea"; count: number }
  | { kind: "returns"; count: number; type?: Return["type"] };

export type LedgerLine = {
  id: LedgerLineId;
  label: string;
  amount: Money;
  sales?: { count: number; units: number };
  movement?: LedgerMovement;
  details?: LedgerDetail[];
};

const CASHEA_VOIDED_RETURN_HELP =
  "La devolución restó el crédito completo, pero de caja solo salió lo cobrado en tienda.";

const isZero = (money: Money) => roundCents(money.usd) === 0 && roundCents(money.ves) === 0;

export function getSummaryFigures(summary: CashCloseSummary): CashCloseFigures {
  return {
    billedOperations: summary.billedOperations,
    hasExactOperationCount: true,
    units: summary.units,
    returnsCount: summary.returnsCount,
    billed: { usd: summary.totalUsd, ves: summary.totalVes },
    returnsCredit: { usd: summary.returnsCreditUsd, ves: summary.returnsCreditVes },
    casheaReceivable: { usd: summary.casheaReceivableUsd, ves: summary.casheaReceivableVes },
    casheaVoidedReturn: { usd: summary.casheaVoidedReturnUsd, ves: summary.casheaVoidedReturnVes },
    produced: { usd: summary.netUsd, ves: summary.netVes },
  };
}

export function getCashCloseFigures(cashClose: CashClose): CashCloseFigures {
  const returnsCredit = { usd: cashClose.total_returns_usd, ves: cashClose.total_returns_ves };
  const casheaReceivable = { usd: cashClose.cashea_receivable_usd ?? 0, ves: cashClose.cashea_receivable_ves ?? 0 };
  const casheaVoidedReturn = {
    usd: cashClose.cashea_voided_return_usd ?? 0,
    ves: cashClose.cashea_voided_return_ves ?? 0,
  };
  const produced = { usd: cashClose.total_usd, ves: cashClose.total_ves };

  return {
    billedOperations: cashClose.total_billed_operations ?? cashClose.total_transactions,
    hasExactOperationCount: cashClose.total_billed_operations != null,
    units: cashClose.total_units_sold,
    returnsCount: cashClose.total_returns,
    billed: {
      usd: roundCents(produced.usd + returnsCredit.usd + casheaReceivable.usd - casheaVoidedReturn.usd),
      ves: roundCents(produced.ves + returnsCredit.ves + casheaReceivable.ves - casheaVoidedReturn.ves),
    },
    returnsCredit,
    casheaReceivable,
    casheaVoidedReturn,
    produced,
  };
}

const zero: Money = { usd: 0, ves: 0 };
const subtract = (a: Money, b: Money): Money => ({ usd: roundCents(a.usd - b.usd), ves: roundCents(a.ves - b.ves) });
const add = (a: Money, b: Money): Money => ({ usd: roundCents(a.usd + b.usd), ves: roundCents(a.ves + b.ves) });

export function getCasheaBreakdown(receivable: Money, orders?: LedgerCasheaOrder[]): CasheaBreakdown | undefined {
  const breakdown = { count: 0, units: 0, billed: { ...zero }, initial: { ...zero } };
  if (isZero(receivable)) return breakdown;
  if (!orders) return undefined;

  const financed = { ...zero };
  const billed = { ...zero };
  const sales = new Set<string>();
  for (const order of orders) {
    const items = order.sale?.transactions;
    if (!order.sale_id || !items?.length || sales.has(order.sale_id)) return undefined;
    sales.add(order.sale_id);
    breakdown.count++;
    const orderInitialUsd = roundCents(order.paid_today_usd);
    const orderReceivableUsd = getCasheaReceivableUsd(order);
    let linesUsd = 0;
    let linesVes = 0;
    for (const item of items) {
      breakdown.units += item.quantity;
      linesUsd += item.total_usd ?? 0;
      linesVes += item.total_ves ?? 0;
    }

    let initialVes: number;
    let receivableVes: number;
    if (order.paid_today_ves != null && order.receivable_ves != null) {
      initialVes = order.paid_today_ves;
      receivableVes = order.receivable_ves;
    } else if (order.total_usd != null) {
      const vesBreakdown = calculateCasheaVesBreakdown({
        totalUsd: order.total_usd,
        paidTodayUsd: orderInitialUsd,
        receivableUsd: orderReceivableUsd,
        exchangeRate: order.exchange_rate,
        saleTotalUsd: roundCents(order.sale_total_usd ?? linesUsd),
      });
      initialVes = vesBreakdown.paidTodayVes;
      receivableVes = vesBreakdown.receivableVes;
    } else {
      initialVes = convertUsdToVes(orderInitialUsd, order.exchange_rate);
      receivableVes = convertUsdToVes(orderReceivableUsd, order.exchange_rate);
    }

    financed.usd += orderReceivableUsd;
    financed.ves += receivableVes;

    if (order.preserves_sale_billed_total ?? order.attached_at != null) {
      const saleBilledUsd = roundCents(order.sale_total_usd ?? linesUsd);
      const saleBilledVes = roundCents(order.sale_total_ves ?? linesVes);
      billed.usd += saleBilledUsd;
      billed.ves += saleBilledVes;
      breakdown.initial.usd += roundCents(saleBilledUsd - orderReceivableUsd);
      breakdown.initial.ves += roundCents(saleBilledVes - receivableVes);
    } else {
      breakdown.initial.usd += orderInitialUsd;
      breakdown.initial.ves += initialVes;
      billed.usd += roundCents(orderInitialUsd + orderReceivableUsd);
      billed.ves += roundCents(initialVes + receivableVes);
    }
  }

  if (!isZero(subtract(financed, receivable))) return undefined;
  breakdown.initial.usd = roundCents(breakdown.initial.usd);
  breakdown.initial.ves = roundCents(breakdown.initial.ves);
  breakdown.billed = { usd: roundCents(billed.usd), ves: roundCents(billed.ves) };
  return breakdown;
}

function getExchangeBreakdown(figures: CashCloseFigures, records?: LedgerReturn[]): ExchangeBreakdown | undefined {
  const exchanges = { count: 0, units: 0, delivered: { ...zero }, credit: { ...zero } };
  if (figures.returnsCount === 0 && isZero(figures.returnsCredit)) return exchanges;
  if (!records || records.length !== figures.returnsCount) return undefined;
  const totalCredit = { ...zero };
  for (const record of records) {
    totalCredit.usd += record.credit_usd;
    totalCredit.ves += record.credit_ves;
    if (record.type !== "exchange") continue;
    exchanges.count++;
    exchanges.credit.usd += record.credit_usd;
    exchanges.credit.ves += record.credit_ves;
    for (const item of record.transactions) {
      exchanges.units += item.quantity;
      exchanges.delivered.usd += item.total_usd ?? 0;
      exchanges.delivered.ves += item.total_ves ?? 0;
    }
  }
  return isZero(subtract(totalCredit, figures.returnsCredit)) ? exchanges : undefined;
}

export function buildCashCloseLedger(
  figures: CashCloseFigures,
  date: string,
  returns?: LedgerReturn[],
  orders?: (LedgerCasheaOrder & Pick<CasheaOrder, "sale_date">)[],
) {
  const exchanges = getExchangeBreakdown(figures, returns);
  const cashea = getCasheaBreakdown(
    figures.casheaReceivable,
    orders?.filter((order) => order.sale_date === date),
  );
  const count = figures.billedOperations - (cashea?.count ?? 0) - (exchanges?.count ?? 0);
  const units = figures.units - (cashea?.units ?? 0) - (exchanges?.units ?? 0);
  const billed = subtract(figures.billed, cashea?.billed ?? zero);
  const salesLabel = cashea ? "Ventas" : "Ventas con y sin Cashea";
  const combinedLabel = cashea?.count ? "Ventas y cambios sin Cashea" : "Ventas y cambios";
  const lines: LedgerLine[] = [
    {
      id: exchanges ? "sales" : "sales-and-exchanges",
      label: exchanges ? salesLabel : combinedLabel,
      amount: subtract(billed, exchanges?.delivered ?? zero),
      sales: figures.hasExactOperationCount && count > 0 ? { count, units } : undefined,
    },
  ];
  if (exchanges) {
    lines.push({
      id: "exchanges",
      movement: { kind: "returns", count: exchanges.count, type: "exchange" },
      label: "Cambios",
      amount: subtract(exchanges.delivered, exchanges.credit),
      details:
        exchanges.count > 0
          ? [
              { label: "Entregado al cliente", amount: exchanges.delivered },
              { label: "Valor de lo devuelto", amount: subtract(zero, exchanges.credit) },
            ]
          : undefined,
    });
  }
  lines.push({
    id: "returns",
    label: exchanges ? "Devoluciones" : "Crédito por cambios y devoluciones",
    amount: subtract(exchanges?.credit ?? zero, figures.returnsCredit),
    movement: { kind: "returns", count: figures.returnsCount - (exchanges?.count ?? 0), type: exchanges && "refund" },
  });
  lines.push(getCasheaLine(figures, orders?.length ?? 0, cashea));

  return { lines, hasCasheaBreakdown: !!cashea, hasExchangeBreakdown: !!exchanges };
}

function getCasheaLine(figures: CashCloseFigures, orderCount: number, cashea?: CasheaBreakdown): LedgerLine {
  const { casheaReceivable, casheaVoidedReturn } = figures;
  const details: LedgerDetail[] = [];
  if (cashea?.count) {
    details.push({ label: "Iniciales cobradas en caja", amount: cashea.initial });
  }
  if (!isZero(casheaReceivable)) {
    details.push({
      label: cashea ? "Monto financiado · fuera del total" : "Monto financiado",
      amount: cashea ? casheaReceivable : subtract(zero, casheaReceivable),
      reference: Boolean(cashea),
    });
  }
  if (!isZero(casheaVoidedReturn)) {
    details.push({
      label: "Cashea anulado por devolución",
      amount: casheaVoidedReturn,
      help: CASHEA_VOIDED_RETURN_HELP,
    });
  }

  return {
    id: "cashea",
    movement: { kind: "cashea", count: orderCount },
    label: "Cashea",
    amount: add(subtract(cashea?.billed ?? zero, casheaReceivable), casheaVoidedReturn),
    details: details.length > 0 ? details : undefined,
  };
}

export { isZero as isLedgerAmountZero };

type HistoryRowBase = {
  id: string;
  date: string;
  figures: CashCloseFigures;
  cashea?: CasheaCollectionStatus;
};

export type CashCloseHistoryRow =
  | (HistoryRowBase & { kind: "closed"; cashClose: CashCloseWithRelations })
  | (HistoryRowBase & { kind: "unclosed" });

type HistoryInput = {
  cashCloses: CashCloseWithRelations[];
  unclosedDays: UnclosedCashCloseDay[];
  casheaStatuses: CasheaCollectionStatus[];
};

export function buildCashCloseHistory({ cashCloses, unclosedDays, casheaStatuses }: HistoryInput) {
  const casheaByDate = new Map(casheaStatuses.map((status) => [status.sale_date, status]));

  const rows: CashCloseHistoryRow[] = [
    ...cashCloses.map((cashClose) => ({
      kind: "closed" as const,
      id: cashClose.id,
      date: cashClose.date,
      figures: getCashCloseFigures(cashClose),
      cashea: casheaByDate.get(cashClose.date),
      cashClose,
    })),
    ...unclosedDays.map((day) => ({
      kind: "unclosed" as const,
      id: `unclosed-${day.date}`,
      date: day.date,
      figures: getSummaryFigures(day.summary),
      cashea: casheaByDate.get(day.date),
    })),
  ];

  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export type UnclosedDayActivity = "none" | "sales" | "returns" | "cashea";

export type CashCloseDayState<T extends CashClose = CashClose> =
  | { kind: "open"; lastClose?: T; isLastCloseYesterday: boolean; skippedDays: number }
  | { kind: "closed"; cashClose: T }
  | { kind: "outdated"; cashClose: T; deltaUsd: number; deltaVes: number }
  | { kind: "unclosed"; activity: UnclosedDayActivity };

type DayStateInput<T extends CashClose> = {
  viewedDate: string;
  todayKey: string;
  figures: CashCloseFigures;
  cashClose?: T;
  lastClose?: T;
  unclosedDates: string[];
};

function isMoneyEqual(a: Money, b: Money) {
  return roundCents(a.usd) === roundCents(b.usd) && roundCents(a.ves) === roundCents(b.ves);
}

function getUnclosedDayActivity(figures: CashCloseFigures): UnclosedDayActivity {
  if (figures.billedOperations > 0) return "sales";
  if (figures.returnsCount > 0 || !isZero(figures.returnsCredit)) return "returns";
  if (!isZero(figures.casheaVoidedReturn)) return "cashea";
  return "none";
}

function isCashCloseOutdated(cashClose: CashClose, figures: CashCloseFigures) {
  const saved = getCashCloseFigures(cashClose);
  return (
    !isMoneyEqual(saved.produced, figures.produced) ||
    !isMoneyEqual(saved.returnsCredit, figures.returnsCredit) ||
    !isMoneyEqual(saved.casheaReceivable, figures.casheaReceivable) ||
    !isMoneyEqual(saved.casheaVoidedReturn, figures.casheaVoidedReturn) ||
    saved.billedOperations !== figures.billedOperations ||
    saved.units !== figures.units ||
    saved.returnsCount !== figures.returnsCount
  );
}

export function getCashCloseDayState<T extends CashClose>({
  viewedDate,
  todayKey,
  figures,
  cashClose,
  lastClose,
  unclosedDates,
}: DayStateInput<T>): CashCloseDayState<T> {
  const isToday = viewedDate === todayKey;

  if (!cashClose) {
    if (!isToday) return { kind: "unclosed", activity: getUnclosedDayActivity(figures) };

    return {
      kind: "open",
      lastClose,
      isLastCloseYesterday: lastClose?.date === shiftCalendarDate(todayKey, -1),
      skippedDays: unclosedDates.filter((date) => !lastClose || date > lastClose.date).length,
    };
  }

  if (isToday && isCashCloseOutdated(cashClose, figures)) {
    return {
      kind: "outdated",
      cashClose,
      deltaUsd: roundCents(figures.produced.usd - cashClose.total_usd),
      deltaVes: roundCents(figures.produced.ves - cashClose.total_ves),
    };
  }

  return { kind: "closed", cashClose };
}
