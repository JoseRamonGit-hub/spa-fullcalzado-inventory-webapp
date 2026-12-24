import { describe, expect, it } from "vitest";
import { formatProductStagnantDays } from "@/features/inventory";
import type { InventoryMovement } from "@/types";
import {
  buildStockSeries,
  formatRelativeDays,
  getCalendarDaysSince,
  getStockLevel,
} from "./product-detail-presentation";

type SeriesEvent = Pick<InventoryMovement, "type" | "quantity" | "stock_before" | "created_at">;

describe("product detail presentation", () => {
  it("classifies stock levels", () => {
    expect(getStockLevel(0, true)).toBe("out");
    expect(getStockLevel(3, true)).toBe("low");
    expect(getStockLevel(2, false)).toBe("ok");
    expect(getStockLevel(4, true)).toBe("ok");
  });

  it("counts calendar days in Caracas time", () => {
    const today = new Date("2026-11-03T15:00:00Z"); // 11:00 a. m. in Caracas
    expect(getCalendarDaysSince("2026-11-03T13:10:00Z", today)).toBe(0);
    // 03:30 UTC on the 3rd is still the 2nd in Caracas
    expect(getCalendarDaysSince("2026-11-03T03:30:00Z", today)).toBe(1);
    expect(getCalendarDaysSince("2026-10-24T12:00:00Z", today)).toBe(10);
    expect(getCalendarDaysSince(null, today)).toBeNull();
  });

  it("formats relative days", () => {
    expect(formatRelativeDays(0)).toBe("Hoy");
    expect(formatRelativeDays(1)).toBe("Ayer");
    expect(formatRelativeDays(5)).toBe("Hace 5 días");
  });

  it("never shows negative days without sales", () => {
    expect(formatProductStagnantDays(-1)).toBe("0 días");
    expect(formatProductStagnantDays(1)).toBe("1 día");
    expect(formatProductStagnantDays(null)).toBe("—");
  });

  it("rebuilds the stock line in chronological order and closes on the current stock", () => {
    const events: SeriesEvent[] = [
      { type: "exit", quantity: 2, stock_before: 13, created_at: "2026-11-03T13:10:00Z" },
      { type: "entry", quantity: 14, stock_before: 0, created_at: "2026-10-18T15:00:00Z" },
      { type: "activation", quantity: 0, stock_before: 14, created_at: "2026-10-19T15:00:00Z" },
    ];
    const now = Date.parse("2026-11-03T15:00:00Z");

    expect(buildStockSeries(events, 11, undefined, now).map((point) => point.stock)).toEqual([0, 14, 11, 11]);
    expect(buildStockSeries([], 11, undefined, now)).toEqual([]);
  });

  it("keeps the closing stock when the entry and its catalog edit share a timestamp", () => {
    const created_at = "2026-11-30T16:59:00Z";
    const events: SeriesEvent[] = [
      { type: "entry", quantity: 2, stock_before: 3, created_at },
      { type: "edit", quantity: 0, stock_before: 3, created_at },
    ];
    const series = buildStockSeries(events, 8, { endDate: "2026-11-30" }, Date.parse("2026-12-18T15:00:00Z"));
    expect(series.map((point) => point.stock)).toEqual([3, 5, 5]);
  });

  it("opens the stock line at the start of the selected period", () => {
    const events: SeriesEvent[] = [
      { type: "entry", quantity: 12, stock_before: 0, created_at: "2026-10-31T13:11:00Z" },
    ];
    const series = buildStockSeries(events, 12, { startDate: "2026-10-05" }, Date.parse("2026-11-03T15:00:00Z"));

    expect(series[0]).toEqual({ time: Date.parse("2026-10-05T04:00:00Z"), stock: 0 });
    expect(series.map((point) => point.stock)).toEqual([0, 0, 12, 12]);
  });

  it("closes a past range at the final Caracas stock without including later sales", () => {
    const series = buildStockSeries(
      [{ type: "entry", quantity: 6, stock_before: 6, created_at: "2026-11-30T16:59:00Z" }],
      7,
      { startDate: "2026-11-29", endDate: "2026-11-30" },
      Date.parse("2026-12-18T15:00:00Z"),
    );

    expect(series.at(-1)).toEqual({ time: Date.parse("2026-12-01T03:59:59.999Z"), stock: 12 });
  });

  it("preserves the adjustment before a sale recorded within the same millisecond", () => {
    const events: SeriesEvent[] = [
      { type: "exit", quantity: 2, stock_before: 4, created_at: "2026-11-03T13:10:00.946242Z" },
      { type: "edit", quantity: -1, stock_before: 5, created_at: "2026-11-03T13:10:00.946111Z" },
    ];

    const now = Date.parse("2026-11-03T15:00:00Z");
    expect(buildStockSeries(events, 2, undefined, now).map((point) => point.stock)).toEqual([5, 4, 2, 2]);
  });

  it("orders same-timestamp return before exit so replacement stock never spikes backwards", () => {
    const events: SeriesEvent[] = [
      { type: "exit", quantity: 1, stock_before: 6, created_at: "2026-11-03T13:10:00Z" },
      { type: "return", quantity: 1, stock_before: 5, created_at: "2026-11-03T13:10:00Z" },
    ];
    const now = Date.parse("2026-11-03T15:00:00Z");

    expect(buildStockSeries(events, 5, undefined, now).map((point) => point.stock)).toEqual([5, 6, 5, 5]);
  });
});
