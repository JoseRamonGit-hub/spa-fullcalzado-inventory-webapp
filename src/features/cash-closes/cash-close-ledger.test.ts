import { describe, expect, it } from "vitest";
import type { CashClose } from "@/types";
import {
  getCashCloseDayState,
  getCashCloseFigures,
  getCasheaBreakdown,
  buildCashCloseLedger,
  type CashCloseFigures,
} from "./cash-close-ledger";

const money = (usd: number) => ({ usd, ves: usd * 80 });

describe("renglones del cuadre", () => {
  it("agrupa iniciales y financiamiento bajo el resultado de Cashea usando los montos de la orden", () => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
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
    const { lines } = buildCashCloseLedger(
      figures,
      "2026-11-19",
      [
        {
          type: "exchange",
          credit_usd: 57,
          credit_ves: 4560,
          transactions: [{ quantity: 1, total_usd: 86, total_ves: 6880 }],
        },
      ],
      [
        { ...order, sale_date: "2026-11-19" },
        { ...order, sale_id: "prior-sale", sale_date: "2026-11-18" },
      ],
    );
    expect(lines[0].sales).toEqual({ count: 2, units: 2 });
    expect(lines.find(({ id }) => id === "cashea")?.movement?.count).toBe(2);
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

  it("conserva el Total facturado de la venta ($89) sin generar ventas negativas cuando una orden asociada difiere ($90)", () => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 1,
      units: 1,
      returnsCount: 0,
      billed: { usd: 89, ves: 3560 },
      returnsCredit: { usd: 0, ves: 0 },
      casheaReceivable: { usd: 54, ves: 2160 },
      casheaVoidedReturn: { usd: 0, ves: 0 },
      produced: { usd: 35, ves: 1400 },
    };
    const attachedOrder = {
      sale_id: "sale-89",
      sale_date: "2026-12-06",
      attached_at: "2026-12-06T16:00:00Z",
      paid_today_usd: 36,
      financed_usd: 54,
      exchange_rate: 40,
      sale_total_usd: 89,
      sale_total_ves: 3560,
      sale: { transactions: [{ quantity: 1, total_usd: 89, total_ves: 3560 }] },
    };

    const { lines } = buildCashCloseLedger(figures, "2026-12-06", [], [attachedOrder]);

    expect(lines.map(({ id, amount }) => [id, amount])).toEqual([
      ["sales", { usd: 0, ves: 0 }],
      ["exchanges", { usd: 0, ves: 0 }],
      ["returns", { usd: 0, ves: 0 }],
      ["cashea", { usd: 35, ves: 1400 }],
    ]);
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Iniciales cobradas en caja", amount: { usd: 35, ves: 1400 } },
      { label: "Monto financiado · fuera del total", amount: { usd: 54, ves: 2160 }, reference: true },
    ]);
  });

  it("conserva el Total facturado de la venta ($90 con recargo) cuando una orden creada con la venta fue ajustada a $89", () => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 1,
      units: 1,
      returnsCount: 0,
      billed: { usd: 90, ves: 3600 },
      returnsCredit: { usd: 0, ves: 0 },
      casheaReceivable: { usd: 54, ves: 2160 },
      casheaVoidedReturn: { usd: 0, ves: 0 },
      produced: { usd: 36, ves: 1440 },
    };
    const adjustedOrder = {
      sale_id: "sale-90",
      sale_date: "2026-12-06",
      attached_at: null,
      preserves_sale_billed_total: true,
      total_usd: 89,
      paid_today_usd: 35,
      financed_usd: 54,
      exchange_rate: 40,
      sale_total_usd: 90,
      sale_total_ves: 3600,
      sale: { transactions: [{ quantity: 1, total_usd: 89, total_ves: 3560 }] },
    };

    const { lines } = buildCashCloseLedger(figures, "2026-12-06", [], [adjustedOrder]);

    expect(lines.map(({ id, amount }) => [id, amount])).toEqual([
      ["sales", { usd: 0, ves: 0 }],
      ["exchanges", { usd: 0, ves: 0 }],
      ["returns", { usd: 0, ves: 0 }],
      ["cashea", { usd: 36, ves: 1440 }],
    ]);
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Iniciales cobradas en caja", amount: { usd: 36, ves: 1440 } },
      { label: "Monto financiado · fuera del total", amount: { usd: 54, ves: 2160 }, reference: true },
    ]);
  });

  it("mantiene la lectura histórica por monto de orden cuando solo hubo un ajuste no monetario", () => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 1,
      units: 1,
      returnsCount: 0,
      billed: { usd: 90, ves: 3600 },
      returnsCredit: { usd: 0, ves: 0 },
      casheaReceivable: { usd: 54, ves: 2160 },
      casheaVoidedReturn: { usd: 0, ves: 0 },
      produced: { usd: 36, ves: 1440 },
    };
    const nonMonetaryAdjustedOrder = {
      sale_id: "sale-legacy-89",
      sale_date: "2026-12-06",
      attached_at: null,
      preserves_sale_billed_total: false,
      total_usd: 90,
      paid_today_usd: 36,
      financed_usd: 54,
      exchange_rate: 40,
      sale_total_usd: 89,
      sale_total_ves: 3560,
      sale: { transactions: [{ quantity: 1, total_usd: 89, total_ves: 3560 }] },
    };

    const { lines } = buildCashCloseLedger(figures, "2026-12-06", [], [nonMonetaryAdjustedOrder]);

    expect(lines.map(({ id, amount }) => [id, amount])).toEqual([
      ["sales", { usd: 0, ves: 0 }],
      ["exchanges", { usd: 0, ves: 0 }],
      ["returns", { usd: 0, ves: 0 }],
      ["cashea", { usd: 36, ves: 1440 }],
    ]);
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

  it("reconcilia el residuo de conversión de 3 pares de $16.40 a 91.2345 Bs/USD (Inicial 1.795,49 Bs. y Por cobrar 2.693,25 Bs.)", () => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 1,
      units: 3,
      returnsCount: 0,
      billed: { usd: 49.2, ves: 4488.74 },
      returnsCredit: { usd: 0, ves: 0 },
      casheaReceivable: { usd: 29.52, ves: 2693.25 },
      casheaVoidedReturn: { usd: 0, ves: 0 },
      produced: { usd: 19.68, ves: 1795.49 },
    };
    const order = {
      sale_id: "sale-precision",
      sale_date: "2026-12-27",
      total_usd: 49.2,
      paid_today_usd: 19.68,
      financed_usd: 29.52,
      paid_today_ves: 1795.49,
      receivable_ves: 2693.25,
      exchange_rate: 91.2345,
      sale: {
        transactions: [
          { quantity: 1, total_usd: 16.4, total_ves: 1496.25 },
          { quantity: 1, total_usd: 16.4, total_ves: 1496.25 },
          { quantity: 1, total_usd: 16.4, total_ves: 1496.24 },
        ],
      },
    };
    const { lines, hasCasheaBreakdown } = buildCashCloseLedger(figures, "2026-12-27", [], [order]);
    expect(hasCasheaBreakdown).toBe(true);
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Iniciales cobradas en caja", amount: { usd: 19.68, ves: 1795.49 } },
      { label: "Monto financiado · fuera del total", amount: { usd: 29.52, ves: 2693.25 }, reference: true },
    ]);
    expect(lines.reduce((sum, line) => sum + line.amount.ves, 0)).toBe(1795.49);
  });

  it.each([30, 20, 10])("separa un reemplazo de $%i de las ventas y devoluciones sin cambio", (replacement) => {
    const figures: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 2,
      units: 2,
      returnsCount: 2,
      billed: money(100 + replacement),
      returnsCredit: money(25),
      casheaReceivable: money(12),
      casheaVoidedReturn: money(3),
      produced: money(66 + replacement),
    };
    const { lines } = buildCashCloseLedger(figures, "2026-11-19", [
      {
        type: "exchange",
        credit_usd: 20,
        credit_ves: 1600,
        transactions: [{ quantity: 1, total_usd: replacement, total_ves: replacement * 80 }],
      },
      { type: "refund", credit_usd: 5, credit_ves: 400, transactions: [] },
    ]);
    expect(lines[0].sales).toEqual({ count: 1, units: 1 });
    expect(lines.map((line) => line.amount)).toEqual([100, replacement - 20, -5, -9].map(money));
    expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
      { label: "Monto financiado", amount: money(-12) },
      { label: "Cashea anulado por devolución", amount: money(3) },
    ]);
    expect(lines.reduce((sum, line) => sum + line.amount.usd, 0)).toBe(figures.produced.usd);
    const combined = buildCashCloseLedger(figures, "2026-11-19", []);
    expect(combined.lines[0]).toMatchObject({
      id: "sales-and-exchanges",
      sales: { count: 2, units: 2 },
      amount: figures.billed,
    });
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

it("reconcilia el desglose Cashea en devolución del mismo día con cambio de tasa intradía y cupón inicial", () => {
  const savedClose: CashClose = {
    id: "close-same-day",
    business_id: "business-1",
    date: "2026-11-19",
    closed_at: "2026-11-19T19:00:00Z",
    closed_by: "user-1",
    exchange_rate: 50,
    total_billed_operations: 1,
    total_transactions: 1,
    total_units_sold: 1,
    total_usd: 0,
    total_ves: -360,
    total_returns: 1,
    total_returns_usd: 100,
    total_returns_ves: 5000,
    cashea_receivable_usd: 64,
    cashea_receivable_ves: 2560,
    cashea_voided_return_usd: 64,
    cashea_voided_return_ves: 3200,
  };
  const figures = getCashCloseFigures(savedClose);
  expect(figures.billed).toEqual({ usd: 100, ves: 4000 });

  const sameDayVoidedOrder = {
    sale_id: "sale-same-day",
    paid_today_usd: 36,
    financed_usd: 60,
    initial_coupon_usd: 4,
    exchange_rate: 40,
    sale: { transactions: [{ quantity: 1, total_usd: 100, total_ves: 4000 }] },
  };
  const { lines } = buildCashCloseLedger(
    figures,
    savedClose.date,
    [{ type: "refund", credit_usd: 100, credit_ves: 5000, transactions: [] }],
    [{ ...sameDayVoidedOrder, sale_date: savedClose.date }],
  );

  expect(lines.map(({ id, amount }) => [id, amount])).toEqual([
    ["sales", { usd: 0, ves: 0 }],
    ["exchanges", { usd: 0, ves: 0 }],
    ["returns", { usd: -100, ves: -5000 }],
    ["cashea", { usd: 100, ves: 4640 }],
  ]);
  expect(lines.find(({ id }) => id === "cashea")?.details).toMatchObject([
    { label: "Iniciales cobradas en caja", amount: { usd: 36, ves: 1440 } },
    { label: "Monto financiado · fuera del total", amount: { usd: 64, ves: 2560 }, reference: true },
    { label: "Cashea anulado por devolución", amount: { usd: 64, ves: 3200 } },
  ]);
  expect(lines.reduce((sum, line) => sum + line.amount.usd, 0)).toBe(figures.produced.usd);
  expect(lines.reduce((sum, line) => sum + line.amount.ves, 0)).toBe(figures.produced.ves);
});

describe("detección de cierre desactualizado y actividad en días pasados sin cierre", () => {
  const baseClose: CashClose = {
    id: "close-2",
    business_id: "business-1",
    date: "2026-11-19",
    closed_at: "2026-11-19T18:00:00Z",
    closed_by: "user-1",
    exchange_rate: 50,
    total_billed_operations: 2,
    total_transactions: 2,
    total_units_sold: 2,
    total_usd: 40,
    total_ves: 2000,
    total_returns: 1,
    total_returns_usd: 50,
    total_returns_ves: 2500,
    cashea_receivable_usd: 60,
    cashea_receivable_ves: 3000,
    cashea_voided_return_usd: 50,
    cashea_voided_return_ves: 2500,
  };
  const saved = getCashCloseFigures(baseClose);

  it.each([
    ["casheaReceivable USD", { casheaReceivable: { usd: 70, ves: 3000 } }],
    ["casheaReceivable Bs.", { casheaReceivable: { usd: 60, ves: 3100 } }],
    ["casheaVoidedReturn USD", { casheaVoidedReturn: { usd: 55, ves: 2500 } }],
    ["casheaVoidedReturn Bs.", { casheaVoidedReturn: { usd: 50, ves: 2750 } }],
    ["returnsCredit USD", { returnsCredit: { usd: 55, ves: 2500 } }],
    ["returnsCredit Bs.", { returnsCredit: { usd: 50, ves: 2600 } }],
  ])("marca el cierre de hoy como desactualizado si cambia %s aunque el Total producido sea igual", (_, patch) => {
    const state = getCashCloseDayState({
      viewedDate: baseClose.date,
      todayKey: baseClose.date,
      cashClose: baseClose,
      figures: { ...saved, ...patch },
      unclosedDates: [],
    });
    expect(state).toMatchObject({ kind: "outdated", deltaUsd: 0, deltaVes: 0 });
  });

  it("mantiene un cierre pasado como cerrado aunque varíen las cifras en vivo", () => {
    const state = getCashCloseDayState({
      viewedDate: baseClose.date,
      todayKey: "2026-11-20",
      cashClose: baseClose,
      figures: { ...saved, casheaReceivable: { usd: 99, ves: 4950 } },
      unclosedDates: [],
    });
    expect(state.kind).toBe("closed");
  });

  it("clasifica la actividad de días pasados sin cierre distinguiendo ventas, devoluciones, Cashea y sin actividad", () => {
    const empty: CashCloseFigures = {
      hasExactOperationCount: true,
      billedOperations: 0,
      units: 0,
      returnsCount: 0,
      billed: { usd: 0, ves: 0 },
      returnsCredit: { usd: 0, ves: 0 },
      casheaReceivable: { usd: 0, ves: 0 },
      casheaVoidedReturn: { usd: 0, ves: 0 },
      produced: { usd: 0, ves: 0 },
    };
    const common = { viewedDate: "2026-11-18", todayKey: "2026-11-19", unclosedDates: [] };

    expect(getCashCloseDayState({ ...common, figures: empty })).toEqual({ kind: "unclosed", activity: "none" });
    expect(getCashCloseDayState({ ...common, figures: { ...empty, billedOperations: 1 } })).toEqual({
      kind: "unclosed",
      activity: "sales",
    });
    expect(
      getCashCloseDayState({
        ...common,
        figures: {
          ...empty,
          returnsCount: 1,
          returnsCredit: { usd: 40, ves: 3600 },
          produced: { usd: -40, ves: -3600 },
        },
      }),
    ).toEqual({ kind: "unclosed", activity: "returns" });
    expect(
      getCashCloseDayState({
        ...common,
        figures: {
          ...empty,
          casheaVoidedReturn: { usd: 57.4, ves: 5740 },
          produced: { usd: 57.4, ves: 5740 },
        },
      }),
    ).toEqual({ kind: "unclosed", activity: "cashea" });
  });
});
