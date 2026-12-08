import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { ScrollShadow } from "./scroll-shadow";

type ResizeCallback = ResizeObserverCallback;

describe("ScrollShadow", () => {
  let observedElements: Element[];
  let resizeCallback: ResizeCallback | null;
  let originalResizeObserver: typeof ResizeObserver | undefined;
  let rafSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    observedElements = [];
    resizeCallback = null;
    originalResizeObserver = globalThis.ResizeObserver;

    class MockResizeObserver {
      constructor(callback: ResizeCallback) {
        resizeCallback = callback;
      }

      observe(element: Element) {
        observedElements.push(element);
      }

      unobserve() {}

      disconnect() {}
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

  it("observes nested tables and updates right shadow when table width grows", () => {
    const { container } = render(
      <ScrollShadow>
        <div data-slot="scroll-header">Header</div>
        <div data-slot="table-container">
          <table>
            <tbody>
              <tr>
                <td>Celda</td>
              </tr>
            </tbody>
          </table>
        </div>
      </ScrollShadow>,
    );

    const viewport = container.querySelector('[data-slot="scroll-shadow-viewport"]') as HTMLElement;
    const table = container.querySelector("table") as HTMLElement;
    const rightShadow = container.querySelectorAll("[data-visible]")[1];

    expect(observedElements).toContain(viewport);
    expect(observedElements).toContain(table);
    expect(rightShadow).toHaveAttribute("data-visible", "false");

    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 300 });
    Object.defineProperty(viewport, "scrollWidth", { configurable: true, value: 600 });
    Object.defineProperty(viewport, "scrollLeft", { configurable: true, value: 0 });

    act(() => {
      resizeCallback?.([], {} as ResizeObserver);
    });

    expect(rightShadow).toHaveAttribute("data-visible", "true");
  });
});
