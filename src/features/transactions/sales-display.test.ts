import { describe, expect, it } from "vitest";
import { canAttachCasheaOrder, getSalesSummary } from "./sales-display";

describe("getSalesSummary", () => {
  it("calcula facturación, créditos y total neto para el mismo período", () => {
    const summary = getSalesSummary(
      [
        { sale_id: null, return_id: null, quantity: 2, price_usd: 30, price_ves: 2_700 },
        { sale_id: null, return_id: null, quantity: 1, price_usd: 40, price_ves: 3_600 },
      ],
      [{ credit_usd: 25, credit_ves: 2_250 }],
    );

    expect(summary).toEqual({
      salesCount: 2,
      units: 3,
      grossUsd: 100,
      grossVes: 9_000,
      returnsCount: 1,
      returnsCreditUsd: 25,
      returnsCreditVes: 2_250,
      netUsd: 75,
      netVes: 6_750,
    });
  });

  it("mantiene el neto igual al facturado cuando no hay devoluciones", () => {
    const summary = getSalesSummary(
      [{ sale_id: null, return_id: null, quantity: 1, price_usd: 45, price_ves: 3_948.75 }],
      [],
    );

    expect(summary.netUsd).toBe(45);
    expect(summary.netVes).toBe(3_948.75);
    expect(summary.returnsCount).toBe(0);
  });

  it("cuenta una Venta multi-Renglón y un Renglón histórico como dos Ventas", () => {
    const summary = getSalesSummary(
      [
        { sale_id: "sale-1", return_id: null, quantity: 2, price_usd: 30, price_ves: 2_700 },
        { sale_id: "sale-1", return_id: null, quantity: 1, price_usd: 40, price_ves: 3_600 },
        { sale_id: null, return_id: null, quantity: 1, price_usd: 20, price_ves: 1_800 },
        { sale_id: null, return_id: "return-1", quantity: 1, price_usd: 15, price_ves: 1_350 },
      ],
      [],
    );

    expect(summary.salesCount).toBe(2);
    expect(summary.units).toBe(5);
    expect(summary.grossUsd).toBe(135);
  });

  it("aplica Por cobrar Cashea y Cashea anulado por devolución sobre el Total producido", () => {
    const summary = getSalesSummary(
      [{ sale_id: "sale-1", return_id: null, quantity: 1, price_usd: 200, price_ves: 16_000 }],
      [{ credit_usd: 100, credit_ves: 8_000 }],
      {
        casheaReceivableUsd: 40,
        casheaReceivableVes: 3_200,
        casheaVoidedReturnUsd: 60,
        casheaVoidedReturnVes: 4_800,
      },
    );

    expect(summary.grossUsd).toBe(200);
    expect(summary.netUsd).toBe(120);
    expect(summary.netVes).toBe(9_600);
  });
});

describe("canAttachCasheaOrder", () => {
  const today = "2026-11-24";
  const baseSale = {
    sale_id: "sale-1",
    return_id: null,
    date: today,
    sales: { cashea_orders: [] },
  };

  it("permite asociar al empleado solo ventas de hoy y al administrador cualquier fecha", () => {
    expect(canAttachCasheaOrder(baseSale, { canAttachPast: false, today })).toBe(true);
    expect(canAttachCasheaOrder({ ...baseSale, date: "2026-11-23" }, { canAttachPast: false, today })).toBe(false);
    expect(canAttachCasheaOrder({ ...baseSale, date: "2026-11-23" }, { canAttachPast: true, today })).toBe(true);
  });

  it("rechaza renglones heredados, cambios y ventas con orden vigente, permite reasociar tras error de registro y bloquea tras devolución del cliente", () => {
    const withOrders = (
      cashea_orders: NonNullable<Parameters<typeof canAttachCasheaOrder>[0]["sales"]>["cashea_orders"],
      date = today,
    ) => ({ ...baseSale, date, sales: { cashea_orders } });
    const voidedOrder = (void_reason: "registration_error" | "customer_return", id = "ord-1") => ({
      id,
      order_number: "6400685",
      status: "voided" as const,
      void_reason,
    });

    expect(canAttachCasheaOrder({ ...baseSale, sale_id: null }, { canAttachPast: true, today })).toBe(false);
    expect(canAttachCasheaOrder({ ...baseSale, return_id: "ret-1" }, { canAttachPast: true, today })).toBe(false);
    expect(
      canAttachCasheaOrder(
        withOrders([{ id: "ord-1", order_number: "6400685", status: "pending", void_reason: null }]),
        { canAttachPast: true, today },
      ),
    ).toBe(false);

    const afterErrorToday = withOrders([voidedOrder("registration_error")]);
    const afterErrorPast = withOrders([voidedOrder("registration_error")], "2026-11-23");
    expect(canAttachCasheaOrder(afterErrorToday, { canAttachPast: false, today })).toBe(true);
    expect(canAttachCasheaOrder(afterErrorPast, { canAttachPast: false, today })).toBe(false);
    expect(canAttachCasheaOrder(afterErrorPast, { canAttachPast: true, today })).toBe(true);

    const afterReturn = withOrders([voidedOrder("customer_return")]);
    expect(canAttachCasheaOrder(afterReturn, { canAttachPast: false, today })).toBe(false);
    expect(canAttachCasheaOrder(afterReturn, { canAttachPast: true, today })).toBe(false);
    expect(
      canAttachCasheaOrder(
        withOrders([voidedOrder("registration_error", "ord-1"), voidedOrder("customer_return", "ord-2")]),
        { canAttachPast: true, today },
      ),
    ).toBe(false);
  });
});
