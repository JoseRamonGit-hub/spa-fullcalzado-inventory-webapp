import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type OverflowTooltipProps = Omit<ComponentProps<"span">, "children" | "content"> & {
  children: ReactNode;
  content?: ReactNode;
  contentClassName?: string;
  focusable?: boolean;
  side?: ComponentProps<typeof TooltipContent>["side"];
};

function checkOverflow(element: HTMLElement | null) {
  if (!element) return false;
  return element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
}

export function OverflowTooltip({
  children,
  content = children,
  className,
  contentClassName,
  focusable = true,
  side = "top",
  tabIndex,
  onPointerEnter,
  onFocus,
  ...props
}: OverflowTooltipProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const measureAndOpen = () => {
    const overflowing = checkOverflow(textRef.current);
    setIsOverflowing(overflowing);
    if (overflowing) setIsOpen(true);
  };

  const spanProps: ComponentProps<"span"> = {
    ...props,
    ref: textRef,
    tabIndex: tabIndex ?? (focusable && isOverflowing ? 0 : undefined),
    className: cn(
      "focus-visible:ring-ring/50 block min-w-0 truncate rounded-xs outline-none focus-visible:ring-2",
      className,
    ),
    onPointerEnter: (event) => {
      onPointerEnter?.(event);
      measureAndOpen();
    },
    onFocus: (event) => {
      onFocus?.(event);
      measureAndOpen();
    },
  };

  // Avoid mounting Radix Tooltip + ResizeObservers for every non-overflowing table cell.
  if (!isOverflowing) {
    return <span {...spanProps}>{children}</span>;
  }

  return (
    <Tooltip
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          setIsOpen(false);
          return;
        }
        const overflowing = checkOverflow(textRef.current);
        setIsOverflowing(overflowing);
        setIsOpen(overflowing);
      }}
    >
      <TooltipTrigger asChild>
        <span {...spanProps}>{children}</span>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={4} className={cn("max-w-xs break-words", contentClassName)}>
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
