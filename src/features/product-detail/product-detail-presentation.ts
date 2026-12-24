import { getMovementSignedQuantity } from "@/features/movements";
import type { InventoryMovement, ProductHistoryRange } from "@/types";
import { formatDateForBackend } from "@/utils/formatters";

const LOW_STOCK_THRESHOLD = 3;

export type StockLevel = "out" | "low" | "ok";

export function getStockLevel(stock: number, active: boolean): StockLevel {
  if (stock <= 0) return "out";
  if (active && stock <= LOW_STOCK_THRESHOLD) return "low";
  return "ok";
}

function calendarDayNumber(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

/** Whole calendar days (Caracas time) between a timestamp and today. */
export function getCalendarDaysSince(dateInput: string | null, today: Date = new Date()): number | null {
  const from = formatDateForBackend(dateInput);
  const to = formatDateForBackend(today);
  if (!from || !to) return null;
  return Math.max(0, calendarDayNumber(to) - calendarDayNumber(from));
}

export function formatRelativeDays(days: number): string {
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  return `Hace ${days} días`;
}

export type StockPoint = { time: number; stock: number };

const toTime = (value: string | null) => (value ? new Date(value).getTime() : Number.NaN);

function chronologicalTieRank(type: InventoryMovement["type"]) {
  if (type === "return") return 0;
  if (type === "exit") return 1;
  return 2;
}

export function buildStockSeries(
  events: Pick<InventoryMovement, "type" | "quantity" | "stock_before" | "created_at">[],
  currentStock: number,
  range?: Pick<ProductHistoryRange, "startDate" | "endDate">,
  now: number = Date.now(),
): StockPoint[] {
  const points: StockPoint[] = [];
  const ordered = events
    .filter((event) => event.stock_before != null && event.quantity !== 0 && getMovementSignedQuantity(event) != null)
    .filter((event) => !Number.isNaN(toTime(event.created_at)))
    .sort(
      (a, b) =>
        toTime(a.created_at) - toTime(b.created_at) || chronologicalTieRank(a.type) - chronologicalTieRank(b.type),
    );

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
