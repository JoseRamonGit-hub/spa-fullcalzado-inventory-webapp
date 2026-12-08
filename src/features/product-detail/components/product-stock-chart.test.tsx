import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ProductStockChart } from "./product-stock-chart";

describe("ProductStockChart", () => {
  it("renders a loading skeleton while history is pending", () => {
    const { container } = render(<ProductStockChart points={[]} isLoading />);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("renders the empty state when fewer than two points exist", () => {
    render(<ProductStockChart points={[{ time: 1_700_000_000_000, stock: 5 }]} isLoading={false} />);
    expect(screen.getByText("Sin movimientos de stock en el período.")).toBeInTheDocument();
  });

  it("renders a lightweight SVG step chart and shows tooltip values on hover", () => {
    const points = [
      { time: Date.UTC(2026, 7, 1, 14, 0), stock: 4 },
      { time: Date.UTC(2026, 7, 5, 14, 0), stock: 10 },
      { time: Date.UTC(2026, 7, 10, 14, 0), stock: 7 },
    ];
    const { container } = render(<ProductStockChart points={points} isLoading={false} />);

    const svg = container.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg?.querySelectorAll("path")).toHaveLength(2);

    const wrapper = svg!.parentElement!;
    Object.defineProperty(wrapper, "getBoundingClientRect", {
      value: () => ({ left: 0, width: 300, top: 0, height: 64, right: 300, bottom: 64, x: 0, y: 0, toJSON: () => {} }),
    });

    fireEvent.pointerMove(wrapper, { clientX: 250 });
    expect(screen.getByText("Stock: 10")).toBeInTheDocument();

    fireEvent.pointerMove(wrapper, { clientX: 298 });
    expect(screen.getByText("Stock: 7")).toBeInTheDocument();

    fireEvent.pointerLeave(wrapper);
    expect(screen.queryByText("Stock: 7")).not.toBeInTheDocument();
  });

  it("spreads points horizontally when all timestamps are equal", () => {
    const timestamp = Date.UTC(2026, 7, 1, 14, 0);
    const { container } = render(
      <ProductStockChart
        points={[
          { time: timestamp, stock: 3 },
          { time: timestamp, stock: 8 },
        ]}
        isLoading={false}
      />,
    );

    const linePath = container.querySelectorAll("svg path")[1];
    expect(linePath?.getAttribute("d")).toContain("H 297.00");
  });
});
