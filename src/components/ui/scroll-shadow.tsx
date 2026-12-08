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

    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleUpdate);
    resizeObserver?.observe(viewport);
    const firstChild = viewport.firstElementChild;
    if (firstChild instanceof HTMLElement) {
      resizeObserver?.observe(firstChild);
    }

    updateVisibleEdges();
    viewport.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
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
