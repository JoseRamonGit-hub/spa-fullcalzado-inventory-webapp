import { describe, expect, it } from "vitest";
import { getReturnAmountDetails, getReturnPermissionBlock, getReturnPresentation } from "./return-presentation";
import type { ReturnSummary } from "./types";

function makeSummary(overrides: Partial<ReturnSummary> = {}): ReturnSummary {
  return {
    returnType: "exchange",
    creditUsd: 40,
    creditVes: 3_510,
    newPurchaseUsd: 60,
    newPurchaseVes: 5_265,
    differenceUsd: 20,
    differenceVes: 1_755,
    ...overrides,
  };
}

describe("getReturnPresentation", () => {
  it("muestra diferencia positiva en verde cuando paga el cliente", () => {
    const presentation = getReturnPresentation(makeSummary(), true);

    expect(presentation.outcomeLabel).toBe("Cliente paga");
    expect(presentation.differenceUsd).toBe(20);
    expect(presentation.differenceClassName).toBe("text-success");
  });

  it("muestra el importe absoluto en rojo cuando paga la tienda", () => {
    const presentation = getReturnPresentation(makeSummary({ differenceUsd: -15, differenceVes: -1_316.25 }), true);

    expect(presentation.outcomeLabel).toBe("Tienda devuelve");
    expect(presentation.differenceUsd).toBe(15);
    expect(presentation.differenceVes).toBe(1_316.25);
    expect(presentation.differenceClassName).toBe("text-destructive");
  });

  it("mantiene neutral un cambio exacto", () => {
    const presentation = getReturnPresentation(makeSummary({ differenceUsd: 0, differenceVes: 0 }), true);

    expect(presentation.outcomeLabel).toBe("Cambio exacto");
    expect(presentation.differenceClassName).toBe("text-foreground");
  });

  it("no comunica una diferencia antes de agregar productos", () => {
    const presentation = getReturnPresentation(makeSummary(), false);

    expect(presentation.outcomeLabel).toBe("Sin resultado");
    expect(presentation.differenceUsd).toBe(0);
    expect(presentation.differenceVes).toBe(0);
  });
});

describe("getReturnAmountDetails", () => {
  it("muestra solo Valor de lo devuelto en una devolución independiente", () => {
    const details = getReturnAmountDetails(
      makeSummary({
        returnType: "refund",
        creditUsd: 49.2,
        creditVes: 4_488.74,
        newPurchaseUsd: 0,
        newPurchaseVes: 0,
        differenceUsd: -49.2,
        differenceVes: -4_488.74,
      }),
      true,
    );

    expect(details).toEqual([{ label: "Valor de lo devuelto", usd: 49.2, ves: 4_488.74 }]);
  });

  it("muestra Valor de lo devuelto y Nueva compra en un cambio", () => {
    const details = getReturnAmountDetails(makeSummary(), true);

    expect(details).toEqual([
      { label: "Valor de lo devuelto", usd: 40, ves: 3_510 },
      { label: "Nueva compra", usd: 60, ves: 5_265 },
    ]);
  });

  it("omite montos en bolívares cuando la tasa no está lista", () => {
    const details = getReturnAmountDetails(makeSummary({ returnType: "refund" }), false);

    expect(details).toEqual([{ label: "Valor de lo devuelto", usd: 40, ves: null }]);
  });
});

describe("getReturnPermissionBlock", () => {
  it("bloquea sin permiso operativo y exige returns.refund para devoluciones o cambios con saldo a favor", () => {
    expect(
      getReturnPermissionBlock({ returnType: "exchange", differenceUsd: 10 }, { canOperate: false, canRefund: true }),
    ).toBe("Tu sesión ya no tiene permisos operativos.");
    expect(
      getReturnPermissionBlock({ returnType: "refund", differenceUsd: -40 }, { canOperate: true, canRefund: false }),
    ).toBe("Solo un administrador puede procesar devoluciones.");
    expect(
      getReturnPermissionBlock({ returnType: "exchange", differenceUsd: -10 }, { canOperate: true, canRefund: false }),
    ).toBe("Solo un administrador puede procesar cambios con saldo a favor.");
    expect(
      getReturnPermissionBlock({ returnType: "exchange", differenceUsd: 10 }, { canOperate: true, canRefund: false }),
    ).toBeNull();
    expect(
      getReturnPermissionBlock({ returnType: "refund", differenceUsd: -40 }, { canOperate: true, canRefund: true }),
    ).toBeNull();
  });
});
