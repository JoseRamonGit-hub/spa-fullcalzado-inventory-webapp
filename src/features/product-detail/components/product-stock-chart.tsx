import { useId, useState } from "react";
import { formatDateTime } from "@/utils/formatters";
import type { StockPoint } from "../product-detail-presentation";

type ProductStockChartProps = {
  points: StockPoint[];
  isLoading: boolean;
};

const VIEWBOX_WIDTH = 300;
const VIEWBOX_HEIGHT = 64;
const PADDING_TOP = 5;
const PADDING_RIGHT = 3;
const PADDING_BOTTOM = 3;
const PADDING_LEFT = 3;

/** Compact step chart of how the stock moved during the selected history period. */
export function ProductStockChart({ points, isLoading }: ProductStockChartProps) {
  const gradientId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (isLoading) {
    return <div className="bg-muted/60 h-16 w-full animate-pulse rounded-md" aria-hidden="true" />;
  }

  if (points.length < 2) {
    return (
      <div className="text-muted-foreground flex h-16 items-center text-xs">
        Sin movimientos de stock en el período.
      </div>
    );
  }

  const plotWidth = VIEWBOX_WIDTH - PADDING_LEFT - PADDING_RIGHT;
  const plotHeight = VIEWBOX_HEIGHT - PADDING_TOP - PADDING_BOTTOM;
  const baselineY = PADDING_TOP + plotHeight;

  let minTime = points[0].time;
  let maxTime = points[0].time;
  let maxStock = 0;
  for (const point of points) {
    if (point.time < minTime) minTime = point.time;
    if (point.time > maxTime) maxTime = point.time;
    if (point.stock > maxStock) maxStock = point.stock;
  }

  const timeSpan = maxTime - minTime || 1;
  // Headroom keeps the line off the top edge when the stock barely moves
  const yDomainMax = Math.ceil(maxStock * 1.25) || 1;

  const coords = points.map((point) => ({
    x: PADDING_LEFT + ((point.time - minTime) / timeSpan) * plotWidth,
    y: baselineY - (Math.max(0, point.stock) / yDomainMax) * plotHeight,
    point,
  }));

  let linePath = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 1; i < coords.length; i++) {
    // stepAfter: hold previous y horizontally until next x, then step vertically to next y
    linePath += ` H ${coords[i].x.toFixed(2)} V ${coords[i].y.toFixed(2)}`;
  }

  const areaPath = `${linePath} V ${baselineY.toFixed(2)} H ${coords[0].x.toFixed(2)} Z`;

  const activeCoord = activeIndex !== null ? coords[activeIndex] : null;
  const tooltipAlignRight = activeCoord ? activeCoord.x > VIEWBOX_WIDTH * 0.62 : false;

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relativeX = ((event.clientX - rect.left) / rect.width) * VIEWBOX_WIDTH;
    // For stepAfter, find the latest point at or before relativeX (falling back to nearest).
    let chosen = 0;
    for (let i = 0; i < coords.length; i++) {
      if (coords[i].x <= relativeX) {
        chosen = i;
      } else {
        if (i === 0 || coords[i].x - relativeX < relativeX - coords[chosen].x) {
          chosen = i;
        }
        break;
      }
    }
    setActiveIndex(chosen);
  };

  return (
    <div
      className="relative h-16 w-full select-none"
      aria-hidden="true"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setActiveIndex(null)}
    >
      <svg
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        preserveAspectRatio="none"
        className="block h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.16} />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="var(--primary)"
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
        {activeCoord ? (
          <line
            x1={activeCoord.x}
            x2={activeCoord.x}
            y1={PADDING_TOP}
            y2={baselineY}
            stroke="var(--border)"
            strokeWidth={1}
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>

      {activeCoord ? (
        <>
          <span
            className="bg-primary ring-background pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2"
            style={{
              left: `${(activeCoord.x / VIEWBOX_WIDTH) * 100}%`,
              top: `${(activeCoord.y / VIEWBOX_HEIGHT) * 100}%`,
            }}
          />
          <div
            className="bg-popover text-popover-foreground pointer-events-none absolute bottom-full z-20 mb-1.5 w-max rounded-md border px-2.5 py-1.5 text-xs shadow-md"
            style={
              tooltipAlignRight
                ? { right: `${Math.max(0, 100 - (activeCoord.x / VIEWBOX_WIDTH) * 100)}%` }
                : { left: `${Math.min(100, (activeCoord.x / VIEWBOX_WIDTH) * 100)}%` }
            }
          >
            <p className="text-muted-foreground">{formatDateTime(activeCoord.point.time)}</p>
            <p className="tabular-value font-semibold">Stock: {activeCoord.point.stock}</p>
          </div>
        </>
      ) : null}
    </div>
  );
}
