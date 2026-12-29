import { describe, expect, it } from "vitest";
import type { CasheaOrderDetail } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { roundCents } from "@/utils/money";
import {
  getCasheaDeductionsUsd,
  getCasheaOrderAmountRows,
  getCasheaOrderHistoryEvents,
  getCasheaReceivableUsd,
  getRelevantCasheaOrder,
  sumCasheaOrders,
  summarizePendingCasheaOrders,
  type SummableCasheaOrder,
} from "./cashea-receivables";

function makeOrder(
  totalUsd: number,
  financedUsd: number,
  initialCouponUsd = 0,
  expectedNetUsd = 0,
): SummableCasheaOrder {
  return {
    status: "pending",
    total_usd: totalUsd,
    paid_today_usd: roundCents(totalUsd - financedUsd - initialCouponUsd),
    financed_usd: financedUsd,
    initial_coupon_usd: initialCouponUsd,
    advance_discount_usd: roundCents((financedUsd * 4) / 100),
    service_fee_pct: 4,
    advance_fee_pct: 4,
    iva_pct: 16,
    islr_pct: 2,
    expected_net_usd: expectedNetUsd,
  };
}

describe("sumCasheaOrders (cálculo agrupado por tasas y cupón inicial)", () => {
  it("reproduce al centavo el Reporte Semanal de Cashea ($457.78) sumando ambas sucursales", () => {
    const fullCalzado: SummableCasheaOrder[] = [
      makeOrder(89, 53.4, 4, 51.2),
      makeOrder(55, 33, 0, 29.17),
      makeOrder(40, 24, 0, 21.21),
      makeOrder(70, 42, 0, 37.13),
      makeOrder(28, 11.2, 0, 9.47),
      makeOrder(25, 15, 0, 13.26),
      makeOrder(29, 17.4, 0, 15.37),
      makeOrder(40, 24, 0, 21.21),
    ];
    const estilos: SummableCasheaOrder[] = [
      makeOrder(40, 16, 0, 13.53),
      makeOrder(59, 23.6, 0, 19.97),
      makeOrder(72, 36, 0, 31.28),
      makeOrder(78, 46.8, 0, 41.37),
      makeOrder(30, 15, 0, 13.03),
      makeOrder(45, 27, 0, 23.87),
      makeOrder(70, 42, 0, 37.13),
      makeOrder(83, 49.8, 0, 44.03),
      makeOrder(47, 18.8, 0, 15.91),
      makeOrder(37, 22.2, 0, 19.62),
    ];

    const fcTotals = sumCasheaOrders(fullCalzado);
    const estTotals = sumCasheaOrders(estilos);
    const allTotals = sumCasheaOrders([...fullCalzado, ...estilos]);

    expect(fcTotals).toEqual({
      count: 8,
      totalUsd: 376,
      paidTodayUsd: 152,
      financedUsd: 220,
      initialCouponUsd: 4,
      serviceFeeUsd: 15.04,
      ivaUsd: 2.41,
      islrUsd: 0.3,
      advanceDiscountUsd: 8.8,
      expectedNetUsd: 198.05,
    });
    expect(estTotals).toEqual({
      count: 10,
      totalUsd: 561,
      paidTodayUsd: 263.8,
      financedUsd: 297.2,
      initialCouponUsd: 0,
      serviceFeeUsd: 22.44,
      ivaUsd: 3.59,
      islrUsd: 0.45,
      advanceDiscountUsd: 11.89,
      expectedNetUsd: 259.73,
    });
    expect(allTotals).toEqual({
      count: 18,
      totalUsd: 937,
      paidTodayUsd: 415.8,
      financedUsd: 517.2,
      initialCouponUsd: 4,
      serviceFeeUsd: 37.48,
      ivaUsd: 6,
      islrUsd: 0.75,
      advanceDiscountUsd: 20.69,
      expectedNetUsd: 457.78,
    });
    expect(roundCents(fcTotals.expectedNetUsd + estTotals.expectedNetUsd)).toBe(457.78);
  });

  it("incluye el cupón inicial al calcular las deducciones de una orden", () => {
    expect(getCasheaDeductionsUsd({ financed_usd: 53.4, initial_coupon_usd: 4, expected_net_usd: 51.2 })).toBe(6.2);
  });

  it("calcula Cuenta por cobrar = $57.40 para $53.40 financiados y $4 de cupón, excluyendo registros no pendientes", () => {
    const pendingWithCoupon = { ...makeOrder(89, 53.4, 4, 51.2), sale_date: "2026-11-25" };
    const collected = { ...makeOrder(50, 30, 0, 26.52), status: "collected" as const, sale_date: "2026-11-20" };
    const voidedReturn = { ...makeOrder(60, 36, 0, 31.83), status: "voided" as const, sale_date: "2026-11-19" };

    expect(getCasheaReceivableUsd(pendingWithCoupon)).toBe(57.4);
    expect(summarizePendingCasheaOrders([pendingWithCoupon, collected, voidedReturn])).toEqual({
      orders_count: 1,
      total_usd: 89,
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      receivable_usd: 57.4,
      service_fee_usd: 3.56,
      iva_usd: 0.57,
      islr_usd: 0.07,
      advance_discount_usd: 2.14,
      expected_net_usd: 51.2,
      oldest_sale_date: "2026-11-25",
    });
  });

  it("conserva Pendientes, Cobradas y anuladas por Devolución del cliente e ignora Error de registro en el contexto comercial", () => {
    expect(getRelevantCasheaOrder([{ id: "err", status: "voided", void_reason: "registration_error" }])).toBeNull();
    expect(
      getRelevantCasheaOrder([
        { id: "err", status: "voided", void_reason: "registration_error" },
        { id: "ret", status: "voided", void_reason: "customer_return" },
      ]),
    ).toMatchObject({ id: "ret" });
    expect(
      getRelevantCasheaOrder([
        { id: "ret", status: "voided", void_reason: "customer_return" },
        { id: "act", status: "pending", void_reason: null },
      ]),
    ).toMatchObject({ id: "act" });
  });
});

describe("getCasheaOrderAmountRows", () => {
  const report = {
    total_usd: 1137.8,
    paid_today_usd: 639.98,
    financed_usd: 497.82,
    initial_coupon_usd: 0,
    expected_net_usd: 426.03,
    advance_discount_usd: 19.91,
    iva_pct: 16,
    islr_pct: 2,
  };

  it("separa los servicios tecnológicos del descuento sobre lo financiado", () => {
    const rows = getCasheaOrderAmountRows(report);
    expect(rows.slice(3)).toEqual([
      { label: "Total de deducciones", value: formatCurrencyUSD(-71.79) },
      { label: "Servicios tecnológicos (con IVA e ISLR)", value: formatCurrencyUSD(51.88), isComponent: true },
      { label: "Descuento sobre el monto financiado", value: formatCurrencyUSD(19.91), isComponent: true },
    ]);
  });

  it("conserva el total registrado para órdenes históricas sin desglose fiscal", () => {
    const rows = getCasheaOrderAmountRows({ ...report, iva_pct: null, islr_pct: null, expected_net_usd: 432.4 });
    expect(rows.slice(3)).toEqual([{ label: "Total de deducciones", value: formatCurrencyUSD(-65.42) }]);
  });

  it("muestra el reembolso del cupón de cuota inicial y calcula correctamente las deducciones", () => {
    const rows = getCasheaOrderAmountRows({
      total_usd: 89,
      paid_today_usd: 31.6,
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      advance_discount_usd: 2.14,
      expected_net_usd: 51.2,
      iva_pct: 16,
      islr_pct: 2,
    });
    expect(rows.slice(2)).toEqual([
      { label: "Monto financiado", value: formatCurrencyUSD(53.4) },
      { label: "Total de deducciones", value: formatCurrencyUSD(-6.2) },
      { label: "Servicios tecnológicos (con IVA e ISLR)", value: formatCurrencyUSD(4.06), isComponent: true },
      { label: "Descuento sobre el monto financiado", value: formatCurrencyUSD(2.14), isComponent: true },
      { label: "Cupón de cuota inicial", value: formatCurrencyUSD(4) },
    ]);
  });
});

describe("getCasheaOrderHistoryEvents", () => {
  const baseOrder: CasheaOrderDetail = {
    id: "order-1",
    business_id: "business-1",
    sale_id: "sale-1",
    order_number: "6400685",
    invoice_number: "1001",
    sale_date: "2026-11-12",
    status: "pending",
    total_usd: 50,
    paid_today_usd: 20,
    financed_usd: 30,
    coupon_usd: 0,
    initial_coupon_usd: 0,
    expected_net_usd: 25,
    service_fee_pct: 4,
    advance_fee_pct: 4,
    advance_discount_usd: 1.2,
    iva_pct: 16,
    islr_pct: 2,
    exchange_rate: 90,
    created_at: "2026-11-12T14:00:00Z",
    created_by: "user-1",
    attached_at: null,
    collected_at: null,
    deposit_id: null,
    void_exchange_rate: null,
    void_note: null,
    void_reason: null,
    voided_at: null,
    voided_by: null,
  };

  it("ordena del evento más reciente al más antiguo y explica autor y valores cambiados en cada ajuste", () => {
    const events = getCasheaOrderHistoryEvents({
      ...baseOrder,
      attached_at: "2026-11-19T18:30:00Z",
      activity: {
        adjustments: [
          {
            id: "adj-1",
            created_at: "2026-11-13T14:00:00Z",
            operator: { fullname: "Maria Admin" },
            note: "Corrección de factura",
            previous_order_number: "6400685",
            new_order_number: "6400685",
            previous_invoice_number: "1000",
            new_invoice_number: "1001",
            previous_total_usd: 50,
            new_total_usd: 50,
            previous_paid_today_usd: 20,
            new_paid_today_usd: 20,
            previous_financed_usd: 30,
            new_financed_usd: 30,
            previous_coupon_usd: 0,
            new_coupon_usd: 0,
            previous_initial_coupon_usd: 0,
            new_initial_coupon_usd: 0,
          },
          {
            id: "adj-2",
            created_at: "2026-11-20T10:00:00Z",
            operator: { fullname: "Carlos Admin" },
            note: "Corrección de inicial",
            previous_order_number: "6400684",
            new_order_number: "6400685",
            previous_invoice_number: "1001",
            new_invoice_number: "1001",
            previous_total_usd: 50,
            new_total_usd: 50,
            previous_paid_today_usd: 25,
            new_paid_today_usd: 20,
            previous_financed_usd: 25,
            new_financed_usd: 30,
            previous_coupon_usd: 0,
            new_coupon_usd: 0,
            previous_initial_coupon_usd: 0,
            new_initial_coupon_usd: 0,
          },
        ],
        depositReversals: [],
      },
    });

    expect(events.map((event) => [event.label, event.actor ?? null, event.note ?? null])).toEqual([
      [
        "Orden ajustada",
        "Carlos Admin",
        "Orden #6400684 → #6400685 · Inicial $25.00 → $20.00 · Monto financiado $25.00 → $30.00\nCorrección de inicial",
      ],
      ["Orden asociada desde Ventas", null, null],
      ["Orden ajustada", "Maria Admin", "Factura 1000 → 1001\nCorrección de factura"],
      ["Venta registrada", null, null],
    ]);
  });

  it("muestra quién aceptó el ajuste del depósito y conserva el detalle tras la reversión", () => {
    const deposit = {
      original_net_usd: 874.8,
      expected_net_usd: 884.3,
      report_adjustments: { iva_withheld: 9.5 },
      adjustment_note: "Reporte oficial",
      operator: { fullname: "Ana" },
    };
    const collected_at = "2026-12-08T15:00:00Z";
    const events = getCasheaOrderHistoryEvents({
      ...baseOrder,
      deposit_id: "dep",
      collected_at,
      status: "collected",
      deposit: { ...deposit, report_business: null, report_business_id: null },
    });
    expect(events[0].note).toContain("Retención de IVA +$9.50");
    expect(events[0].note).toContain("Ana");
    expect(events[0].note).toContain("Reporte oficial");
    const reverted = getCasheaOrderHistoryEvents({
      ...baseOrder,
      activity: {
        adjustments: [],
        depositReversals: [
          {
            deposit_id: "dep",
            collected_at,
            deposit: { ...deposit, reverted_at: "2026-12-09T15:00:00Z", revert_note: "Revisión" },
          },
        ],
      },
    });
    expect(reverted[1]).toEqual(events[0]);
  });

  it("conserva autor, cobro y reversión previa en una orden anulada", () => {
    const voidedEvents = getCasheaOrderHistoryEvents({
      ...baseOrder,
      status: "voided",
      voided_at: "2026-11-24T14:00:00Z",
      void_reason: "registration_error",
      void_note: "Registro duplicado",
      void_operator: { fullname: "Maria Admin" },
      activity: {
        adjustments: [],
        depositReversals: [
          {
            deposit_id: "old-deposit",
            collected_at: "2026-11-15T14:00:00Z",
            deposit: { reverted_at: "2026-11-16T15:00:00Z", revert_note: "Monto equivocado" },
          },
        ],
      },
    });

    expect(voidedEvents.map((event) => [event.label, event.actor ?? null, event.note ?? null])).toEqual([
      ["Anulada · Error de registro", "Maria Admin", "Registro duplicado"],
      ["Depósito Cashea revertido", null, "Monto equivocado"],
      ["Cobrada en un Depósito Cashea", null, null],
      ["Orden registrada", null, null],
    ]);
  });
});
