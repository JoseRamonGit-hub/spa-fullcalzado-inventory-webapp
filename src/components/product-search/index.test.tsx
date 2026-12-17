import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProductSearch } from "./";

vi.mock("@/features/inventory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/inventory")>()),
  useProducts: () => ({
    data: [
      {
        id: "p-1",
        business_id: "b-1",
        code: "FL-40",
        description: "Fila Disruptor II T40",
        price_usd: 44,
        stock: 6,
        active: true,
        created_at: null,
        updated_at: null,
        stagnantSince: null,
        stagnantDays: null,
      },
    ],
  }),
}));

describe("ProductSearch", () => {
  it("invierte la lista hacia arriba cuando no hay espacio debajo en su contenedor con scroll", () => {
    const { container } = render(
      <TooltipProvider>
        <div data-testid="scroll-container" style={{ overflowY: "auto" }}>
          <ProductSearch value="" onChange={vi.fn()} options={{ showPrice: true }} />
        </div>
      </TooltipProvider>,
    );

    const scrollContainer = screen.getByTestId("scroll-container");
    vi.spyOn(scrollContainer, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 500,
      left: 0,
      right: 400,
      width: 400,
      height: 400,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    const anchor = container.querySelector(".relative") as HTMLElement;
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue({
      top: 440,
      bottom: 472,
      left: 16,
      right: 384,
      width: 368,
      height: 32,
      x: 16,
      y: 440,
      toJSON: () => ({}),
    });

    const input = screen.getByPlaceholderText("Buscar por código o descripción…");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "FL" } });

    const option = screen.getByText("Fila Disruptor II T40");
    const dropdown = option.closest("div.absolute");
    expect(dropdown).toHaveClass("bottom-full");
    expect(dropdown).not.toHaveClass("top-full");
  });

  it("cierra la lista desplegable con Escape sin propagar el evento al documento", () => {
    const documentKeyDown = vi.fn();
    document.addEventListener("keydown", documentKeyDown);

    try {
      render(
        <TooltipProvider>
          <ProductSearch value="" onChange={vi.fn()} />
        </TooltipProvider>,
      );

      const input = screen.getByPlaceholderText("Buscar por código o descripción…");
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: "FL" } });
      expect(screen.getByText("Fila Disruptor II T40")).toBeInTheDocument();

      fireEvent.keyDown(input, { key: "Escape" });

      expect(screen.queryByText("Fila Disruptor II T40")).not.toBeInTheDocument();
      expect(documentKeyDown).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", documentKeyDown);
    }
  });
});
