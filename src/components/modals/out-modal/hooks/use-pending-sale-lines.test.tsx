import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PendingSaleLine } from "../types";
import { usePendingSaleLines } from "./use-pending-sale-lines";

function makeLine(overrides: Partial<PendingSaleLine> = {}): PendingSaleLine {
  return {
    tempId: "line-1",
    productId: "prod-1",
    code: "PREC-1640",
    description: "Calzado precisión",
    quantity: 1,
    priceUsd: 16.4,
    priceVes: 1496.25,
    totalUsd: 16.4,
    totalVes: 1496.25,
    availableStock: 10,
    ...overrides,
  };
}

describe("usePendingSaleLines", () => {
  it("calcula $49.20 y Bs 4488.74 para tres pares de $16.40 a 91.2345 Bs/USD juntos o en renglones separados", () => {
    const grouped = renderHook(() => usePendingSaleLines(91.2345));
    act(() => {
      grouped.result.current.addPendingSaleLine(
        makeLine({ tempId: "g-1", quantity: 3, totalUsd: 49.2, totalVes: 4488.74 }),
      );
    });

    expect(grouped.result.current.totalAmountUsd).toBe(49.2);
    expect(grouped.result.current.totalAmountVes).toBe(4488.74);
    expect(grouped.result.current.pendingSaleLines.map((line) => line.totalVes)).toEqual([4488.74]);

    const split = renderHook(() => usePendingSaleLines(91.2345));
    act(() => {
      split.result.current.addPendingSaleLine(makeLine({ tempId: "s-1" }));
      split.result.current.addPendingSaleLine(makeLine({ tempId: "s-2" }));
      split.result.current.addPendingSaleLine(makeLine({ tempId: "s-3" }));
    });

    expect(split.result.current.totalAmountUsd).toBe(49.2);
    expect(split.result.current.totalAmountVes).toBe(4488.74);
    expect(split.result.current.pendingSaleLines.map((line) => line.totalVes)).toEqual([1496.25, 1496.25, 1496.24]);
  });

  it("separa $89 en productos y $1 de recargo en $90 facturados y conserva la suma en Bs. al distribuir céntimos", () => {
    const { result } = renderHook(() => usePendingSaleLines(91.2345, 1));
    act(() => {
      result.current.addPendingSaleLine(
        makeLine({ tempId: "l-1", code: "BOTA-50", priceUsd: 50, totalUsd: 50, totalVes: 4561.73 }),
      );
      result.current.addPendingSaleLine(
        makeLine({ tempId: "l-2", code: "SAND-39", priceUsd: 39, totalUsd: 39, totalVes: 3558.15 }),
      );
    });

    expect(result.current.productsTotalUsd).toBe(89);
    expect(result.current.productsTotalVes).toBe(8119.88);
    expect(result.current.surchargeUsd).toBe(1);
    expect(result.current.surchargeVes).toBe(91.23);
    expect(result.current.totalAmountUsd).toBe(90);
    expect(result.current.totalAmountVes).toBe(8211.11);
    expect(result.current.pendingSaleLines.map((line) => line.totalVes)).toEqual([4561.73, 3558.15]);
  });
});
