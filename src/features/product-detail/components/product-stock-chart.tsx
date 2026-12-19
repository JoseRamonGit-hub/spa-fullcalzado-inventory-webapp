import { useId, useState } from "react";
import { formatDate, formatDateTime } from "@/utils/formatters";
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

export function ProductStockChart({ points, isLoading }: ProductStockChartProps) {
  const gradientId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const title = <span className="operational-label text-muted-foreground">Evolución del stock</span>;

  if (isLoading) {
    return (
      <div className="flex flex-col gap-1">
        {title}
        <div className="bg-muted/60 h-[72px] w-full animate-pulse rounded-md" aria-hidden="true" />
      </div>
    );
  }

  if (points.length < 2) {
    return (
      <div className="text-muted-foreground flex min-h-16 flex-col gap-2 text-xs">
        {title}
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

  const timeSpan = maxTime - minTime;
  const yDomainMax = maxStock || 1;

  const coords = points.map((point, index) => ({
    x:
      PADDING_LEFT +
      (timeSpan > 0 ? (point.time - minTime) / timeSpan : index / Math.max(1, points.length - 1)) * plotWidth,
    y: baselineY - (Math.max(0, point.stock) / yDomainMax) * plotHeight,
    point,
  }));

  let linePath = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 1; i < coords.length; i++) {
    linePath += ` H ${coords[i].x.toFixed(2)} V ${coords[i].y.toFixed(2)}`;
  }

  const areaPath = `${linePath} V ${baselineY.toFixed(2)} H ${coords[0].x.toFixed(2)} Z`;

  const activeCoord = activeIndex !== null ? coords[activeIndex] : null;
  const tooltipAlignRight = activeCoord ? activeCoord.x > VIEWBOX_WIDTH * 0.62 : false;

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;

    const relativeX = ((event.clientX - rect.left) / rect.width) * VIEWBOX_WIDTH;
    let chosen = 0;
    for (let i = 0; i < coords.length; i++) {
      if (coords[i].x <= relativeX) {
        chosen = i;
      } else {
        break;
      }
    }
    setActiveIndex(chosen);
  };

  const first = points[0];
  const last = points[points.length - 1];
  const startDate = formatDate(first.time);
  const endDate = formatDate(last.time);

  return (
    <figure>
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
        {title}
        <span className="text-muted-foreground tabular-value flex gap-3 text-[11px] @3xl:text-xs">
          <span>
            Inicio <strong className="text-foreground">{first.stock}</strong>
          </span>
          <span>
            Máx. <strong className="text-foreground">{maxStock}</strong>
          </span>
          <span>
            Fin <strong className="text-foreground">{last.stock}</strong>
          </span>
        </span>
      </figcaption>
      <div
        className="relative h-14 w-full select-none"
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
      <p className="text-muted-foreground tabular-value flex justify-between text-[11px]">
        <span>{startDate}</span>
        {startDate !== endDate ? <span>{endDate}</span> : null}
      </p>
    </figure>
  );
}
