import { describe, expect, it } from "vitest";
import { getCasheaDeductionsUsd, sumCasheaOrders, type SummableCasheaOrder } from "./cashea-receivables";

function makeOrder(
  totalUsd: number,
  financedUsd: number,
  initialCouponUsd = 0,
  expectedNetUsd = 0,
): SummableCasheaOrder {
  return {
    status: "pending",
    total_usd: totalUsd,
    financed_usd: financedUsd,
    initial_coupon_usd: initialCouponUsd,
    service_fee_pct: 4,
    advance_fee_pct: 4,
    iva_pct: 16,
    islr_pct: 2,
    expected_net_usd: expectedNetUsd,
  };
}

describe("sumCasheaOrders (cálculo por lote y cupón inicial)", () => {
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
    expect((Math.round(fcTotals.expectedNetUsd * 100) + Math.round(estTotals.expectedNetUsd * 100)) / 100).toBe(457.78);
  });

  it("incluye el cupón inicial al calcular las deducciones de una orden", () => {
    expect(getCasheaDeductionsUsd({ financed_usd: 53.4, initial_coupon_usd: 4, expected_net_usd: 51.2 })).toBe(6.2);
  });
});
