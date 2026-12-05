import { describe, expect, it } from "vitest";
import type { CashClose } from "@/types";
import {
  getCashCloseDayState,
  getCashCloseFigures,
  getCasheaBreakdown,
  getExchangeBreakdown,
  getLedgerLines,
  type CashCloseFigures,
} from "./cash-close-ledger";

const money = (usd: number) => ({ usd, ves: usd * 80 });

describe("renglones del cuadre", () => {
  it("agrupa iniciales y financiamiento bajo el resultado de Cashea usando los montos de la orden", () => {
    const figures: CashCloseFigures = {
      billedOperations: 4,
      units: 4,
      returnsCount: 1,
      billed: { usd: 236, ves: 19555 },
      returnsCredit: money(57),
      casheaReceivable: { usd: 54, ves: 4725 },
      casheaVoidedReturn: money(3),
      produced: { usd: 128, ves: 10510 },
    };
    // La venta en inventario sumó $89, pero la orden Cashea pasó por $90 ($36 inicial + $54 financiado).
    const order = {
      sale_id: "sale",
      paid_today_usd: 36,
      financed_usd: 54,
      exchange_rate: 87.5,
      sale: { transactions: [{ quantity: 1, total_usd: 89, total_ves: 7787.5 }] },
    };
    const cashea = getCasheaBreakdown(figures.casheaReceivable, [order]);
    const lines = getLedgerLines(figures, { count: 1, units: 1, delivered: money(86), credit: money(57) }, cashea);
    expect(lines.map(({ id, amount }) => [id, amount.usd])).toEqual([
      ["sales", 60],
      ["exchanges", 29],
      ["returns", 0],
      ["cashea", 39],
    ]);
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Iniciales cobradas en caja", amount: { usd: 36, ves: 3150 } },
      { label: "Monto financiado · fuera del total", amount: { usd: 54, ves: 4725 }, reference: true },
      { label: "Cashea anulado por devolución", amount: money(3) },
    ]);
    expect(lines.reduce((sum, line) => sum + line.amount.usd, 0)).toBeCloseTo(figures.produced.usd);
    expect(lines.reduce((sum, line) => sum + line.amount.ves, 0)).toBe(figures.produced.ves);
    expect(getCasheaBreakdown(figures.casheaReceivable, [])).toBeUndefined();
  });

  it("incluye el cupón en cuota inicial en el por cobrar Cashea al reconciliar el cierre de caja", () => {
    const receivable = { usd: 57.4, ves: 2296 };
    const order = {
      sale_id: "sale-coupon",
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      exchange_rate: 40,
      sale: { transactions: [{ quantity: 1, total_usd: 89, total_ves: 3560 }] },
    };
    const breakdown = getCasheaBreakdown(receivable, [order]);
    expect(breakdown).toEqual({
      count: 1,
      units: 1,
      billed: { usd: 89, ves: 3560 },
      initial: { usd: 31.6, ves: 1264 },
    });
  });

  it.each([30, 20, 10])("separa un reemplazo de $%i de las ventas y devoluciones sin cambio", (replacement) => {
    const figures: CashCloseFigures = {
      billedOperations: 2,
      units: 2,
      returnsCount: 2,
      billed: money(100 + replacement),
      returnsCredit: money(25),
      casheaReceivable: money(12),
      casheaVoidedReturn: money(3),
      produced: money(66 + replacement),
    };
    const exchanges = getExchangeBreakdown(figures, [
      {
        type: "exchange",
        credit_usd: 20,
        credit_ves: 1600,
        transactions: [{ quantity: 1, total_usd: replacement, total_ves: replacement * 80 }],
      },
      { type: "refund", credit_usd: 5, credit_ves: 400, transactions: [] },
    ]);
    expect(exchanges).toEqual({ count: 1, units: 1, delivered: money(replacement), credit: money(20) });
    const lines = getLedgerLines(figures, exchanges);
    expect(lines.map((line) => line.amount)).toEqual([100, replacement - 20, -5, -9].map(money));
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Monto financiado", amount: money(-12) },
      { label: "Cashea anulado por devolución", amount: money(3) },
    ]);
    expect(lines.reduce((sum, line) => sum + line.amount.usd, 0)).toBe(figures.produced.usd);
    expect(getExchangeBreakdown(figures, [])).toBeUndefined();
  });
});

it("marca el cierre de hoy como desactualizado si solo cambió el total en bolívares", () => {
  const cashClose: CashClose = {
    id: "close-1",
    business_id: "business-1",
    date: "2026-11-19",
    closed_at: "2026-11-19T13:51:00Z",
    closed_by: "user-1",
    exchange_rate: 80,
    total_billed_operations: 3,
    total_transactions: 3,
    total_units_sold: 4,
    total_usd: 100,
    total_ves: 8000,
    total_returns: 0,
    total_returns_usd: 0,
    total_returns_ves: 0,
    cashea_receivable_usd: null,
    cashea_receivable_ves: null,
    cashea_voided_return_usd: null,
    cashea_voided_return_ves: null,
  };
  const saved = getCashCloseFigures(cashClose);
  const input = { viewedDate: cashClose.date, todayKey: cashClose.date, cashClose, unclosedDates: [] };
  const figures = { ...saved, produced: { usd: 100, ves: 8100 } };

  expect(getCashCloseDayState({ ...input, figures: saved }).kind).toBe("closed");
  expect(getCashCloseDayState({ ...input, figures })).toMatchObject({
    kind: "outdated",
    deltaUsd: 0,
    deltaVes: 100,
  });
});
