import { describe, expect, it } from "vitest";
import {
  addProductToCasheaReturnItems,
  buildInitialCasheaReturnItems,
  evaluateCasheaReturnDraft,
  removeCasheaReturnItem,
  updateCasheaReturnItemQuantity,
  type CasheaReturnOriginalLine,
} from "./cashea-return-draft";

const originalLines: CasheaReturnOriginalLine[] = [
  {
    productId: "prod-1",
    code: "ZAP-01",
    description: "Deportivo Blanco 40",
    quantity: 1,
    priceUsd: 50,
  },
  {
    productId: "prod-2",
    code: "ZAP-02",
    description: "Casual Negro 42",
    quantity: 1,
    priceUsd: 50,
  },
];

describe("movimiento en caja con un reemplazo", () => {
  const order = { total_usd: 100, paid_today_usd: 40, financed_usd: 56, initial_coupon_usd: 4 };
  const items = buildInitialCasheaReturnItems(originalLines);

  it.each([
    {
      mode: "replace_cash",
      newPaidTodayUsd: null,
      expectedUsd: 10,
      expectedVes: 912.35,
      direction: "collect_from_customer",
    },
    {
      mode: "replace_cashea",
      newPaidTodayUsd: 20,
      expectedUsd: -20,
      expectedVes: -1824.69,
      direction: "refund_to_customer",
    },
    { mode: "replace_cashea", newPaidTodayUsd: 40, expectedUsd: 0, expectedVes: 0, direction: "even" },
  ] as const)(
    "calcula $mode con inicial $newPaidTodayUsd a tasa vigente",
    ({ mode, newPaidTodayUsd, expectedUsd, expectedVes, direction }) => {
      expect(
        evaluateCasheaReturnDraft({
          order,
          originalLines,
          returnedItems: items,
          exchangeItems: [items[0]],
          mode,
          newPaidTodayUsd,
          exchangeRate: 91.2345,
          note: "Cambio",
        }),
      ).toMatchObject({
        cashDeltaUsd: expectedUsd,
        cashDeltaVes: expectedVes,
        cashDirection: direction,
        canSubmit: true,
      });
    },
  );

  it.each([
    ["replace_cash", null, 60, 5474.07],
    ["replace_cashea", 20, 30, 2737.03],
  ] as const)(
    "calcula %s después de una devolución parcial sin volver a acreditar el par devuelto",
    (mode, newPaidTodayUsd, cashDeltaUsd, cashDeltaVes) => {
      expect(
        evaluateCasheaReturnDraft({
          order,
          originalLines,
          returnedItems: [items[0]],
          exchangeItems: [items[0]],
          mode,
          newPaidTodayUsd,
          exchangeRate: 91.2345,
          note: "Cambio",
          priorReturnsCount: 1,
        }),
      ).toMatchObject({ creditUsd: 50, cashDeltaUsd, cashDeltaVes, hasPriorReturns: true });
    },
  );

  it("conserva la diferencia en bolívares cuando los dólares cuadran y el efectivo se redondea por renglón", () => {
    const lowPriceLines = [{ ...originalLines[0], priceUsd: 0.02, quantity: 3 }];
    const lowPriceItems = buildInitialCasheaReturnItems(lowPriceLines);

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 0.06, paid_today_usd: 0.06, financed_usd: 0, initial_coupon_usd: 0 },
        originalLines: lowPriceLines,
        returnedItems: lowPriceItems,
        exchangeItems: lowPriceItems,
        mode: "replace_cash",
        exchangeRate: 91.2345,
        note: "Cambio",
      }),
    ).toMatchObject({ cashDeltaUsd: 0, cashDeltaVes: -0.01, cashDirection: "refund_to_customer", cashAmountVes: 0.01 });
  });

  it("indica la acción en cada moneda cuando el redondeo cambia el sentido del movimiento", () => {
    const returnedLines = [{ ...originalLines[0], priceUsd: 4.99 }];
    const outgoingLines = [{ ...originalLines[1], priceUsd: 0.02, quantity: 200 }];

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 4.99, paid_today_usd: 3.99, financed_usd: 1, initial_coupon_usd: 0 },
        originalLines: returnedLines,
        returnedItems: buildInitialCasheaReturnItems(returnedLines),
        exchangeItems: buildInitialCasheaReturnItems(outgoingLines),
        mode: "replace_cash",
        exchangeRate: 91.2345,
        note: "Cambio",
      }),
    ).toMatchObject({
      cashDeltaUsd: 0.01,
      cashDeltaVes: -0.03,
      cashActionLabel: "Cliente paga",
      cashActionLabelVes: "Tienda devuelve",
      cashAmountVes: 0.03,
    });
  });
});

describe("buildInitialCasheaReturnItems y edición de productos", () => {
  it("pre-carga los renglones originales con sus precios históricos y agrupa códigos repetidos", () => {
    const items = buildInitialCasheaReturnItems([
      originalLines[0],
      { ...originalLines[0], quantity: 2 },
      originalLines[1],
    ]);

    expect(items).toEqual([
      {
        productId: "prod-1",
        code: "ZAP-01",
        description: "Deportivo Blanco 40",
        quantity: 3,
        unitPriceUsd: 50,
        priceSource: "historical",
      },
      {
        productId: "prod-2",
        code: "ZAP-02",
        description: "Casual Negro 42",
        quantity: 1,
        unitPriceUsd: 50,
        priceSource: "historical",
      },
    ]);
  });

  it("conserva el precio histórico al re-agregar un producto de la venta original aunque haya cambiado en catálogo", () => {
    const initial = buildInitialCasheaReturnItems(originalLines);
    const afterRemove = removeCasheaReturnItem(initial, initial[0]);

    const afterReAdd = addProductToCasheaReturnItems(
      afterRemove,
      { id: "prod-1", code: "ZAP-01", description: "Deportivo Blanco 40", priceUsd: 75 },
      1,
      originalLines,
    );

    expect(afterReAdd.find((item) => item.productId === "prod-1")).toEqual({
      productId: "prod-1",
      code: "ZAP-01",
      description: "Deportivo Blanco 40",
      quantity: 1,
      unitPriceUsd: 50,
      priceSource: "historical",
    });
  });

  it("aplica el precio de catálogo vigente cuando se agrega un producto distinto a la venta original", () => {
    const initial = buildInitialCasheaReturnItems(originalLines);

    const updated = addProductToCasheaReturnItems(
      initial,
      { id: "prod-3", code: "ZAP-03", description: "Sandalia Café 38", priceUsd: 40 },
      2,
      originalLines,
    );

    expect(updated.find((item) => item.productId === "prod-3")).toEqual({
      productId: "prod-3",
      code: "ZAP-03",
      description: "Sandalia Café 38",
      quantity: 2,
      unitPriceUsd: 40,
      priceSource: "catalog",
    });
  });

  it("incrementa la cantidad si se vuelve a agregar un producto ya presente en la lista", () => {
    const initial = buildInitialCasheaReturnItems(originalLines);

    const updated = addProductToCasheaReturnItems(
      initial,
      { id: "prod-1", code: "ZAP-01", description: "Deportivo Blanco 40", priceUsd: 80 },
      2,
      originalLines,
    );

    expect(updated).toHaveLength(2);
    expect(updated[0]).toMatchObject({ productId: "prod-1", quantity: 3, unitPriceUsd: 50, priceSource: "historical" });
  });

  it("actualiza cantidades y elimina el renglón si la cantidad pasa a 0 o menos", () => {
    const initial = buildInitialCasheaReturnItems(originalLines);
    const incremented = updateCasheaReturnItemQuantity(initial, initial[0], 2);
    expect(incremented[0]?.quantity).toBe(2);

    const removed = updateCasheaReturnItemQuantity(incremented, incremented[0], 0);
    expect(removed).toHaveLength(1);
    expect(removed[0]?.productId).toBe("prod-2");
  });
});

describe("evaluateCasheaReturnDraft", () => {
  it("calcula el movimiento real en caja descontando Monto financiado y Cupón de cuota inicial", () => {
    const items = buildInitialCasheaReturnItems(originalLines);

    const evaluation = evaluateCasheaReturnDraft({
      order: { total_usd: 100, paid_today_usd: 36, financed_usd: 60, initial_coupon_usd: 4 },
      originalLines,
      returnedItems: items,
      exchangeRate: 50,
      note: "Cliente devolvió el pedido completo",
    });

    expect(evaluation).toMatchObject({
      itemsCreditUsd: 100,
      saleTotalUsd: 100,
      matchesOriginalSale: true,
      isAlteredFromOriginalSale: false,
      hasOrderSaleTotalMismatch: false,
      useOrderTotalCredit: false,
      orderTotalAdjustmentUsd: 0,
      creditUsd: 100,
      creditVes: 5000,
      receivableUsd: 64,
      receivableVes: 3200,
      cashDeltaUsd: -36,
      cashDeltaVes: -1800,
      cashAmountUsd: 36,
      cashAmountVes: 1800,
      cashDirection: "refund_to_customer",
      cashActionLabel: "Tienda devuelve",
      hasPriorReturns: false,
      canProceedToConfirm: true,
      canSubmit: true,
    });
  });

  it("cuadra al centavo sin deriva con 3 unidades cuando el total de la Orden Cashea difiere del total de la Venta", () => {
    const threeUnitLines: CasheaReturnOriginalLine[] = [
      { productId: "prod-3u", code: "U3-01", description: "Zapato 3U", quantity: 3, priceUsd: 30 },
    ];
    const items = buildInitialCasheaReturnItems(threeUnitLines);

    const evaluation = evaluateCasheaReturnDraft({
      order: { total_usd: 89, paid_today_usd: 35.6, financed_usd: 53.4, initial_coupon_usd: 0 },
      originalLines: threeUnitLines,
      returnedItems: items,
      exchangeRate: 95.5,
      note: "Devolución total con diferencia en orden",
    });

    expect(evaluation).toMatchObject({
      itemsCreditUsd: 90,
      saleTotalUsd: 90,
      matchesOriginalSale: true,
      isAlteredFromOriginalSale: false,
      hasOrderSaleTotalMismatch: true,
      useOrderTotalCredit: true,
      orderTotalAdjustmentUsd: -1,
      creditUsd: 89,
      creditVes: 8499.5,
      receivableUsd: 53.4,
      receivableVes: 5099.7,
      cashDeltaUsd: -35.6,
      cashDeltaVes: -3399.8,
      cashAmountUsd: 35.6,
      cashAmountVes: 3399.8,
      cashDirection: "refund_to_customer",
      canSubmit: true,
    });
  });

  it("desactiva el ajuste automático al total de la orden y advierte alteración si el Administrador edita los productos", () => {
    const threeUnitLines: CasheaReturnOriginalLine[] = [
      { productId: "prod-3u", code: "U3-01", description: "Zapato 3U", quantity: 3, priceUsd: 30 },
    ];
    const initial = buildInitialCasheaReturnItems(threeUnitLines);
    const alteredItems = updateCasheaReturnItemQuantity(initial, initial[0], 2);

    const evaluation = evaluateCasheaReturnDraft({
      order: { total_usd: 89, paid_today_usd: 35.6, financed_usd: 53.4, initial_coupon_usd: 0 },
      originalLines: threeUnitLines,
      returnedItems: alteredItems,
      exchangeRate: 100,
      note: "Solo devolvió 2 unidades tras devolución previa",
      priorReturnsCount: 1,
    });

    expect(evaluation).toMatchObject({
      itemsCreditUsd: 60,
      saleTotalUsd: 90,
      matchesOriginalSale: false,
      isAlteredFromOriginalSale: true,
      hasOrderSaleTotalMismatch: true,
      useOrderTotalCredit: false,
      orderTotalAdjustmentUsd: 0,
      creditUsd: 60,
      creditVes: 6000,
      receivableUsd: 53.4,
      receivableVes: 5340,
      cashDeltaUsd: -6.6,
      cashDeltaVes: -660,
      hasPriorReturns: true,
      canSubmit: true,
    });
  });

  it("detecta cobro al cliente o saldo neutro en caja en devoluciones encadenadas", () => {
    const initial = buildInitialCasheaReturnItems(originalLines);
    const oneItem = removeCasheaReturnItem(initial, initial[1]);

    const collectEval = evaluateCasheaReturnDraft({
      order: { total_usd: 100, paid_today_usd: 40, financed_usd: 60, initial_coupon_usd: 0 },
      originalLines,
      returnedItems: oneItem,
      exchangeRate: 100,
      note: "Devolución encadenada menor a lo financiado",
    });

    expect(collectEval).toMatchObject({
      creditUsd: 50,
      receivableUsd: 60,
      cashDeltaUsd: 10,
      cashDeltaVes: 1000,
      cashAmountUsd: 10,
      cashAmountVes: 1000,
      cashDirection: "collect_from_customer",
      cashActionLabel: "Cliente paga",
    });

    const evenEval = evaluateCasheaReturnDraft({
      order: { total_usd: 100, paid_today_usd: 50, financed_usd: 50, initial_coupon_usd: 0 },
      originalLines,
      returnedItems: oneItem,
      exchangeRate: 100,
      note: "Devolución encadenada exacta",
    });

    expect(evenEval).toMatchObject({
      cashDeltaUsd: 0,
      cashDeltaVes: 0,
      cashAmountUsd: 0,
      cashAmountVes: 0,
      cashDirection: "even",
      cashActionLabel: "Sin movimiento en caja",
    });
  });

  it("bloquea confirmación y envío cuando faltan productos, nota o tasa vigente", () => {
    const items = buildInitialCasheaReturnItems(originalLines);

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 100, paid_today_usd: 40, financed_usd: 60, initial_coupon_usd: 0 },
        originalLines,
        returnedItems: [],
        exchangeRate: 90,
        note: "Nota válida",
      }),
    ).toMatchObject({ canProceedToConfirm: false, canSubmit: false });

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 100, paid_today_usd: 40, financed_usd: 60, initial_coupon_usd: 0 },
        originalLines,
        returnedItems: items,
        exchangeRate: 90,
        note: "   ",
      }),
    ).toMatchObject({ canProceedToConfirm: false, canSubmit: false });

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 100, paid_today_usd: 40, financed_usd: 60, initial_coupon_usd: 0 },
        originalLines,
        returnedItems: items,
        exchangeRate: null,
        note: "Nota válida",
      }),
    ).toMatchObject({ canProceedToConfirm: true, canSubmit: false, creditVes: null, cashDeltaVes: null });
  });

  it("mantiene paridad con process_return al devolver o cambiar tres pares de $16.40 a 91.2345 con orden vigente", () => {
    const pairLines: CasheaReturnOriginalLine[] = [
      { productId: "prod-a", code: "P-1", description: "Par A", quantity: 3, priceUsd: 16.4 },
      { productId: "prod-b", code: "P-2", description: "Par B", quantity: 1, priceUsd: 20 },
    ];
    const returned = [
      {
        productId: "prod-a",
        code: "P-1",
        description: "Par A",
        quantity: 3,
        unitPriceUsd: 16.4,
        priceSource: "historical" as const,
      },
    ];
    const exchange = [
      {
        productId: "prod-c",
        code: "P-3",
        description: "Par C",
        quantity: 3,
        unitPriceUsd: 16.4,
        priceSource: "catalog" as const,
      },
    ];

    expect(
      evaluateCasheaReturnDraft({
        order: { total_usd: 69.2, paid_today_usd: 29.2, financed_usd: 40, initial_coupon_usd: 0 },
        originalLines: pairLines,
        returnedItems: returned,
        exchangeItems: exchange,
        orderStatus: "live",
        exchangeRate: 91.2345,
        note: "",
      }),
    ).toMatchObject({
      creditUsd: 49.2,
      creditVes: 4488.74,
      exchangeTotalUsd: 49.2,
      exchangeTotalVes: 4488.74,
      cashDeltaUsd: 0,
      cashDeltaVes: 0,
    });
  });
});
