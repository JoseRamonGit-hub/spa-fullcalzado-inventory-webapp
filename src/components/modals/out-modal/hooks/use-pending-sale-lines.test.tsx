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
});
