import * as React from "react";

import { cn } from "@/lib/utils";

type ScrollShadowProps = React.ComponentProps<"div"> & {
  containerClassName?: string;
};

function ScrollShadow({ className, containerClassName, children, ...props }: ScrollShadowProps) {
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const [visibleEdges, setVisibleEdges] = React.useState({ left: false, right: false });

  React.useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let frameId: number | null = null;
    const updateVisibleEdges = () => {
      frameId = null;
      const maxScrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const nextLeft = viewport.scrollLeft > 1;
      const nextRight = viewport.scrollLeft < maxScrollLeft - 1;

      setVisibleEdges((currentEdges) =>
        currentEdges.left === nextLeft && currentEdges.right === nextRight
          ? currentEdges
          : { left: nextLeft, right: nextRight },
      );
    };

    const scheduleUpdate = () => {
      if (frameId !== null) return;
      frameId = window.requestAnimationFrame(updateVisibleEdges);
    };

    const observedElements = new WeakSet<HTMLElement>();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleUpdate);

    const observeElement = (element: Element | null) => {
      if (!(element instanceof HTMLElement) || observedElements.has(element)) return;
      observedElements.add(element);
      resizeObserver?.observe(element);
    };

    const syncObservedElements = () => {
      observeElement(viewport);
      viewport.querySelectorAll(":scope > *, table").forEach(observeElement);
    };

    const mutationObserver =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver((records) => {
            let needsSync = false;
            for (const record of records) {
              if (record.target === viewport) {
                needsSync = true;
                break;
              }
              for (const node of record.addedNodes) {
                if (node instanceof HTMLElement && (node.tagName === "TABLE" || node.querySelector("table"))) {
                  needsSync = true;
                  break;
                }
              }
              if (needsSync) break;
            }
            if (needsSync) syncObservedElements();
            scheduleUpdate();
          });

    syncObservedElements();
    mutationObserver?.observe(viewport, { childList: true, subtree: true });
    updateVisibleEdges();
    viewport.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      viewport.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  return (
    <div data-slot="scroll-shadow" className={cn("relative min-h-0 min-w-0", containerClassName)}>
      <div
        ref={viewportRef}
        data-slot="scroll-shadow-viewport"
        className={cn(
          "focus-visible:ring-ring/50 h-full w-full outline-none focus-visible:ring-2 focus-visible:ring-inset",
          className,
        )}
        {...props}
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        data-visible={visibleEdges.left}
        className="from-foreground/10 pointer-events-none absolute inset-y-0 left-0 z-[2] w-4 bg-linear-to-r to-transparent opacity-0 transition-opacity duration-150 data-[visible=true]:opacity-100 motion-reduce:transition-none"
      />
      <div
        aria-hidden="true"
        data-visible={visibleEdges.right}
        className="from-foreground/10 pointer-events-none absolute inset-y-0 right-0 z-[2] w-4 bg-linear-to-l to-transparent opacity-0 transition-opacity duration-150 data-[visible=true]:opacity-100 motion-reduce:transition-none"
      />
    </div>
  );
}

export { ScrollShadow };
