import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OverflowTooltip } from "./overflow-tooltip";

function setOverflow(element: HTMLElement, overflowing: boolean) {
  Object.defineProperty(element, "clientWidth", { configurable: true, value: 100 });
  Object.defineProperty(element, "scrollWidth", { configurable: true, value: overflowing ? 200 : 100 });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: 20 });
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: 20 });
}

describe("OverflowTooltip", () => {
  let observers: Array<{ callback: ResizeObserverCallback; elements: Set<Element> }>;
  let originalResizeObserver: typeof ResizeObserver | undefined;
  let rafSpy: ReturnType<typeof vi.spyOn>;

  function triggerResize(target: Element) {
    for (const observer of observers) {
      if (observer.elements.has(target)) {
        observer.callback([{ target } as ResizeObserverEntry], {} as ResizeObserver);
      }
    }
  }

  beforeEach(() => {
    observers = [];
    originalResizeObserver = globalThis.ResizeObserver;

    class MockResizeObserver {
      private record: { callback: ResizeObserverCallback; elements: Set<Element> };

      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, elements: new Set() };
        observers.push(this.record);
      }

      observe(element: Element) {
        this.record.elements.add(element);
      }

      unobserve(element: Element) {
        this.record.elements.delete(element);
      }

      disconnect() {
        this.record.elements.clear();
      }
    }

    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });
  });

  afterEach(() => {
    rafSpy.mockRestore();
    if (originalResizeObserver) {
      globalThis.ResizeObserver = originalResizeObserver;
    } else {
      Reflect.deleteProperty(globalThis, "ResizeObserver");
    }
  });

  it("renders a plain non-focusable span when not overflowing and mounts tooltip only when overflowing", () => {
    const { container } = render(
      <TooltipProvider delayDuration={0}>
        <OverflowTooltip>Texto truncado</OverflowTooltip>
      </TooltipProvider>,
    );

    const span = screen.getByText("Texto truncado");
    expect(span).not.toHaveAttribute("tabindex");
    expect(container.querySelector('[data-slot="tooltip-trigger"]')).toBeNull();

    setOverflow(span, true);
    act(() => {
      triggerResize(span);
    });

    const trigger = screen.getByText("Texto truncado");
    expect(trigger).toHaveAttribute("tabindex", "0");
    expect(container.querySelector('[data-slot="tooltip-trigger"]')).toBe(trigger);

    setOverflow(trigger, true);
    fireEvent.focus(trigger);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Texto truncado");

    setOverflow(trigger, false);
    act(() => {
      triggerResize(trigger);
    });

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.getByText("Texto truncado")).not.toHaveAttribute("tabindex");
    expect(container.querySelector('[data-slot="tooltip-trigger"]')).toBeNull();
  });

  it("omits tabIndex when focusable is false even while overflowing", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <OverflowTooltip focusable={false}>Solo lectura</OverflowTooltip>
      </TooltipProvider>,
    );

    const span = screen.getByText("Solo lectura");
    setOverflow(span, true);
    act(() => {
      triggerResize(span);
    });

    expect(screen.getByText("Solo lectura")).not.toHaveAttribute("tabindex");
  });

  it("shares a single ResizeObserver across multiple instances", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <OverflowTooltip>Uno</OverflowTooltip>
        <OverflowTooltip>Dos</OverflowTooltip>
        <OverflowTooltip>Tres</OverflowTooltip>
      </TooltipProvider>,
    );

    expect(observers).toHaveLength(1);
    expect(observers[0]?.elements.size).toBe(3);
  });
});
