import { describe, expect, it } from "vitest";
import { roundCents } from "@/utils/money";
import { createCasheaDepositDraft, evaluateCasheaDepositDraft, type CasheaDepositDraft } from "./cashea-deposit-draft";

const TODAY = "2026-11-24";

function makeDepositOrder(
  id: string,
  totalUsd: number,
  financedUsd: number,
  initialCouponUsd = 0,
  overrides: {
    service_fee_pct?: number;
    advance_fee_pct?: number;
    iva_pct?: number | null;
    islr_pct?: number | null;
    expected_net_usd?: number;
  } = {},
) {
  return {
    id,
    status: "pending" as const,
    total_usd: totalUsd,
    paid_today_usd: roundCents(totalUsd - financedUsd - initialCouponUsd),
    financed_usd: financedUsd,
    initial_coupon_usd: initialCouponUsd,
    service_fee_pct: overrides.service_fee_pct ?? 4,
    advance_fee_pct: overrides.advance_fee_pct ?? 4,
    iva_pct: "iva_pct" in overrides ? (overrides.iva_pct ?? null) : 16,
    islr_pct: "islr_pct" in overrides ? (overrides.islr_pct ?? null) : 2,
    advance_discount_usd: roundCents((financedUsd * (overrides.advance_fee_pct ?? 4)) / 100),
    expected_net_usd: overrides.expected_net_usd ?? 0,
  };
}

const ORDERS = [makeDepositOrder("order-1", 89, 53.4, 4), makeDepositOrder("order-2", 28, 11.2, 0)];

function evaluate(overrides: Partial<CasheaDepositDraft> = {}, orders = ORDERS) {
  return evaluateCasheaDepositDraft(
    {
      ...createCasheaDepositDraft(TODAY),
      receivedVes: 2427.2,
      ...overrides,
    },
    orders,
    TODAY,
  );
}

describe("evaluateCasheaDepositDraft", () => {
  it("calcula neto esperado agrupado por tasas, tasa implícita, equivalente en USD y diferencia", () => {
    const result = evaluate({ receivedVes: 2427.2, appliedRate: 40, reference: "  REF-100  " });

    expect(result.fieldErrors).toEqual({});
    expect(result.preview).toEqual({
      expectedNetUsd: 60.68,
      receivedVes: 2427.2,
      impliedRate: 40,
      receivedUsd: 60.68,
      differenceUsd: 0,
      hasDiscrepancy: false,
    });
    expect(result.deposit).toEqual({
      orderIds: ["order-1", "order-2"],
      receivedVes: 2427.2,
      depositDate: TODAY,
      appliedRate: 40,
      reference: "REF-100",
    });
  });

  it("no marca discrepancia con diferencias menores a $0.05 y sí a partir de $0.05 en cualquier sentido", () => {
    const withinTolerance = evaluate({ receivedVes: 2425.6, appliedRate: 40 });
    expect(withinTolerance.preview.differenceUsd).toBe(0.04);
    expect(withinTolerance.preview.hasDiscrepancy).toBe(false);

    const receivedLess = evaluate({ receivedVes: 2425.2, appliedRate: 40 });
    expect(receivedLess.preview.differenceUsd).toBe(0.05);
    expect(receivedLess.preview.hasDiscrepancy).toBe(true);

    const receivedMore = evaluate({ receivedVes: 2429.2, appliedRate: 40 });
    expect(receivedMore.preview.differenceUsd).toBe(-0.05);
    expect(receivedMore.preview.hasDiscrepancy).toBe(true);
  });

  it("deja tasa implícita en null cuando el neto esperado es cero o negativo y permite registrar el depósito", () => {
    const tinyOrder = makeDepositOrder("order-neg", 100, 1, 0);
    const result = evaluate({ receivedVes: 40, reference: "   " }, [tinyOrder]);

    expect(result.fieldErrors).toEqual({});
    expect(result.preview.expectedNetUsd).toBeLessThanOrEqual(0);
    expect(result.preview.impliedRate).toBeNull();
    expect(result.deposit).toEqual({
      orderIds: ["order-neg"],
      receivedVes: 40,
      depositDate: TODAY,
      appliedRate: null,
      reference: null,
    });
  });

  it("rechaza bolívares vacíos, menores o iguales a cero o con más de dos decimales", () => {
    expect(evaluate({ receivedVes: null }).fieldErrors.receivedVes).toBe("Campo obligatorio");
    expect(evaluate({ receivedVes: 0 }).fieldErrors.receivedVes).toBe("Debe ser mayor a 0");
    expect(evaluate({ receivedVes: -10 }).fieldErrors.receivedVes).toBe("Debe ser mayor a 0");
    expect(evaluate({ receivedVes: 10.123 }).fieldErrors.receivedVes).toBe("Máximo dos decimales");
    expect(evaluate({ receivedVes: 10.123 }).deposit).toBeNull();
  });

  it("rechaza fechas inválidas o futuras", () => {
    expect(evaluate({ depositDate: "2026-02-30" }).fieldErrors.depositDate).toBe("Fecha inválida");
    expect(evaluate({ depositDate: "2026-11-25" }).fieldErrors.depositDate).toBe("No puede ser una fecha futura");
    expect(evaluate({ depositDate: "2026-11-25" }).deposit).toBeNull();
  });

  it("valida la tasa aplicada opcional con hasta cuatro decimales y mayor a cero", () => {
    expect(evaluate({ appliedRate: 40.1234 }).deposit?.appliedRate).toBe(40.1234);
    expect(evaluate({ appliedRate: 0 }).fieldErrors.appliedRate).toBe("Debe ser mayor a 0");
    expect(evaluate({ appliedRate: 40.12345 }).fieldErrors.appliedRate).toBe("Tasa inválida, máximo cuatro decimales");
    expect(evaluate({ appliedRate: Number.NaN }).deposit).toBeNull();
  });

  it("no construye depósito si no hay órdenes seleccionadas", () => {
    expect(evaluate({}, []).deposit).toBeNull();
  });

  it("convierte Bs 1007.50 a 100 Bs/USD en $10.08 y redondea empates exactos igual que PostgreSQL", () => {
    const tie = evaluate({ receivedVes: 1007.5, appliedRate: 100 }, [makeDepositOrder("order-tie", 20, 12, 0)]);
    expect(tie.preview.receivedUsd).toBe(10.08);

    const floatHazard = evaluate({ receivedVes: 100.5, appliedRate: 100 }, [makeDepositOrder("order-fh", 20, 12, 0)]);
    expect(floatHazard.preview.receivedUsd).toBe(1.01);
  });
});
