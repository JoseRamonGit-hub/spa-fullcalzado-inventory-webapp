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
});
