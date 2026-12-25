import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePendingReturn } from "./use-pending-return";
import type { PendingReturnItem, PendingExchangeItem } from "../types";

function makeReturnItem(overrides: Partial<PendingReturnItem> = {}): PendingReturnItem {
  return {
    tempId: "ret-1",
    productId: "prod-1",
    code: "SHO-01",
    description: "Zapatos Nike",
    quantity: 1,
    priceUsd: 60,
    priceVes: 2400,
    totalUsd: 60,
    totalVes: 2400,
    ...overrides,
  };
}

function makeExchangeItem(overrides: Partial<PendingExchangeItem> = {}): PendingExchangeItem {
  return {
    tempId: "exc-1",
    productId: "prod-2",
    code: "SHO-02",
    description: "Zapatos Adidas",
    quantity: 1,
    priceUsd: 80,
    priceVes: 3200,
    totalUsd: 80,
    totalVes: 3200,
    availableStock: 5,
    ...overrides,
  };
}

describe("usePendingReturn", () => {
  it("calcula diferencia positiva y negativa (nueva compra - crédito) en USD y VES", () => {
    const { result } = renderHook(() => usePendingReturn());

    act(() => {
      result.current.addReturnItem(makeReturnItem({ tempId: "r1", totalUsd: 60, totalVes: 2400 }));
      result.current.addExchangeItem(makeExchangeItem({ tempId: "e1", totalUsd: 80, totalVes: 3200 }));
    });

    expect(result.current.returnType).toBe("exchange");
    expect(result.current.differenceUsd).toBe(20);
    expect(result.current.differenceVes).toBe(800);

    act(() => {
      result.current.addReturnItem(makeReturnItem({ tempId: "r2", totalUsd: 40, totalVes: 1600 }));
    });

    expect(result.current.creditUsd).toBe(100);
    expect(result.current.differenceUsd).toBe(-20);
    expect(result.current.differenceVes).toBe(-800);
  });

  it("alterna entre refund y exchange al agregar o quitar todos los items de intercambio y clearAll reinicia todo", () => {
    const { result } = renderHook(() => usePendingReturn());

    act(() => result.current.addReturnItem(makeReturnItem()));
    expect(result.current.returnType).toBe("refund");

    act(() => result.current.addExchangeItem(makeExchangeItem({ tempId: "e1" })));
    expect(result.current.returnType).toBe("exchange");

    act(() => result.current.removeExchangeItem("e1"));
    expect(result.current.returnType).toBe("refund");

    act(() => result.current.addExchangeItem(makeExchangeItem({ tempId: "e2" })));
    act(() => result.current.clearAll());

    expect(result.current.returnItems).toEqual([]);
    expect(result.current.exchangeItems).toEqual([]);
    expect(result.current.creditUsd).toBe(0);
    expect(result.current.newPurchaseUsd).toBe(0);
  });

  it("mantiene paridad de $49.20 y Bs 4488.74 para tres pares de $16.40 a 91.2345 Bs/USD juntos o separados", () => {
    const grouped = renderHook(() => usePendingReturn(91.2345));
    act(() => {
      grouped.result.current.addReturnItem(
        makeReturnItem({
          tempId: "g-1",
          quantity: 3,
          priceUsd: 16.4,
          priceVes: 1496.25,
          totalUsd: 49.2,
          totalVes: 4488.74,
        }),
      );
    });

    expect(grouped.result.current.creditUsd).toBe(49.2);
    expect(grouped.result.current.creditVes).toBe(4488.74);
    expect(grouped.result.current.differenceUsd).toBe(-49.2);
    expect(grouped.result.current.differenceVes).toBe(-4488.74);

    const split = renderHook(() => usePendingReturn(91.2345));
    act(() => {
      split.result.current.addReturnItem(
        makeReturnItem({ tempId: "s-1", priceUsd: 16.4, priceVes: 1496.25, totalUsd: 16.4, totalVes: 1496.25 }),
      );
      split.result.current.addReturnItem(
        makeReturnItem({ tempId: "s-2", priceUsd: 16.4, priceVes: 1496.25, totalUsd: 16.4, totalVes: 1496.25 }),
      );
      split.result.current.addReturnItem(
        makeReturnItem({ tempId: "s-3", priceUsd: 16.4, priceVes: 1496.25, totalUsd: 16.4, totalVes: 1496.25 }),
      );
    });

    expect(split.result.current.creditUsd).toBe(49.2);
    expect(split.result.current.creditVes).toBe(4488.74);
    expect(split.result.current.differenceUsd).toBe(-49.2);
    expect(split.result.current.differenceVes).toBe(-4488.74);
  });
});
