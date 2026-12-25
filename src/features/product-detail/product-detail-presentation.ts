import { getMovementSignedQuantity } from "@/features/movements";
import type { InventoryMovement, ProductHistoryRange } from "@/types";

export type StockPoint = { time: number; stock: number };

const toTime = (value: string | null) => (value ? new Date(value).getTime() : Number.NaN);

export function buildStockSeries(
  newestFirst: Pick<InventoryMovement, "type" | "quantity" | "stock_before" | "created_at">[],
  currentStock: number,
  range?: Pick<ProductHistoryRange, "startDate" | "endDate">,
  now: number = Date.now(),
): StockPoint[] {
  const points: StockPoint[] = [];
  const ordered = newestFirst
    .filter((event) => event.stock_before != null && event.quantity !== 0 && getMovementSignedQuantity(event) != null)
    .filter((event) => !Number.isNaN(toTime(event.created_at)))
    .reverse();

  for (const event of ordered) {
    const time = toTime(event.created_at);
    const stockBefore = event.stock_before ?? 0;
    if (points.length === 0) {
      // Caracas has no DST, so its midnight is always 04:00 UTC.
      const startTime = range?.startDate ? Date.parse(`${range.startDate}T00:00:00-04:00`) : Number.NaN;
      if (startTime < time) points.push({ time: startTime, stock: stockBefore });
      points.push({ time, stock: stockBefore });
    }
    points.push({ time, stock: stockBefore + (getMovementSignedQuantity(event) ?? 0) });
  }

  if (points.length === 0) return points;
  const lastPoint = points[points.length - 1];
  const endTime = range?.endDate ? Date.parse(`${range.endDate}T23:59:59.999-04:00`) : now;
  points.push({
    time: Math.max(lastPoint.time, Math.min(now, endTime)),
    stock: endTime < now ? lastPoint.stock : currentStock,
  });
  return points;
}
