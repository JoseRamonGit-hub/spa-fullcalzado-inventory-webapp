import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type OverflowTooltipProps = Omit<ComponentProps<"span">, "children" | "content"> & {
  children: ReactNode;
  content?: ReactNode;
  contentClassName?: string;
  focusable?: boolean;
  side?: ComponentProps<typeof TooltipContent>["side"];
};

type OverflowListener = (overflowing: boolean) => void;

const listeners = new Map<HTMLElement, OverflowListener>();
const pendingElements = new Set<HTMLElement>();
let frameId: number | null = null;
let isScheduled = false;
let sharedObserver: ResizeObserver | null = null;

function checkOverflow(element: HTMLElement) {
  return element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
}

function flushMeasurements() {
  frameId = null;
  isScheduled = false;
  const results: Array<[OverflowListener, boolean]> = [];

  for (const element of pendingElements) {
    const listener = listeners.get(element);
    if (!listener) continue;
    results.push([listener, checkOverflow(element)]);
  }
  pendingElements.clear();

  for (const [listener, overflowing] of results) {
    listener(overflowing);
  }
}

function scheduleMeasurement(element: HTMLElement) {
  pendingElements.add(element);
  if (isScheduled) return;
  isScheduled = true;
  const scheduledId = window.requestAnimationFrame(flushMeasurements);
  if (isScheduled) frameId = scheduledId;
}

function observeOverflow(element: HTMLElement, listener: OverflowListener) {
  listeners.set(element, listener);

  if (typeof ResizeObserver !== "undefined") {
    if (!sharedObserver) {
      sharedObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target instanceof HTMLElement && listeners.has(entry.target)) {
            scheduleMeasurement(entry.target);
          }
        }
      });
    }
    sharedObserver.observe(element);
  }

  return () => {
    listeners.delete(element);
    pendingElements.delete(element);
    sharedObserver?.unobserve(element);

    if (listeners.size === 0) {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      isScheduled = false;
      sharedObserver?.disconnect();
      sharedObserver = null;
    }
  };
}

export function OverflowTooltip({
  children,
  content = children,
  className,
  contentClassName,
  focusable = true,
  side = "top",
  tabIndex,
  ...props
}: OverflowTooltipProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;

    return observeOverflow(element, (overflowing) => {
      setIsOverflowing(overflowing);
      if (!overflowing) setIsOpen(false);
    });
  }, [isOverflowing]);

  useEffect(() => {
    const element = textRef.current;
    if (!element) return;
    scheduleMeasurement(element);
  }, [children]);

  const spanClassName = cn(
    "focus-visible:ring-ring/50 block min-w-0 truncate rounded-xs outline-none focus-visible:ring-2",
    className,
  );

  if (!isOverflowing) {
    return (
      <span ref={textRef} tabIndex={tabIndex} className={spanClassName} {...props}>
        {children}
      </span>
    );
  }

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setIsOpen(false);
      return;
    }

    const element = textRef.current;
    const overflowing = element ? checkOverflow(element) : false;
    setIsOverflowing(overflowing);
    setIsOpen(overflowing);
  };

  return (
    <Tooltip open={isOpen} onOpenChange={handleOpenChange}>
      <TooltipTrigger asChild>
        <span ref={textRef} tabIndex={tabIndex ?? (focusable ? 0 : undefined)} className={spanClassName} {...props}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={4} className={cn("max-w-xs break-words", contentClassName)}>
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
