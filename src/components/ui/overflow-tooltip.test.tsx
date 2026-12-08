import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OverflowTooltip } from "./overflow-tooltip";

function setOverflow(element: HTMLElement, overflowing: boolean) {
  Object.defineProperty(element, "clientWidth", { configurable: true, value: 100 });
  Object.defineProperty(element, "scrollWidth", { configurable: true, value: overflowing ? 200 : 100 });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: 20 });
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: 20 });
}

describe("OverflowTooltip", () => {
  it("keeps the span focusable by default and opens tooltip on focus only when overflowing", () => {
    const { container } = render(
      <TooltipProvider delayDuration={0}>
        <OverflowTooltip>Texto truncado</OverflowTooltip>
      </TooltipProvider>,
    );

    const trigger = screen.getByText("Texto truncado");
    expect(trigger).toHaveAttribute("tabindex", "0");

    setOverflow(trigger, false);
    fireEvent.focus(trigger);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.blur(trigger);
    setOverflow(trigger, true);
    fireEvent.focus(trigger);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Texto truncado");
    expect(container.querySelector('[data-slot="tooltip-trigger"]')).toBe(trigger);
  });

  it("omits tabIndex when focusable is false", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <OverflowTooltip focusable={false}>Solo lectura</OverflowTooltip>
      </TooltipProvider>,
    );

    expect(screen.getByText("Solo lectura")).not.toHaveAttribute("tabindex");
  });
});
