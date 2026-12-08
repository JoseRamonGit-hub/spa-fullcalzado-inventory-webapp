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
  onPointerDown,
  ...props
}: OverflowTooltipProps) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setIsOpen(false);
      return;
    }

    const overflowing = checkOverflow(textRef.current);
    setIsOverflowing(overflowing);
    setIsOpen(overflowing);
  };

  return (
    <Tooltip open={isOpen} onOpenChange={handleOpenChange}>
      <TooltipTrigger asChild>
        <span
          ref={textRef}
          tabIndex={tabIndex ?? (focusable ? 0 : undefined)}
          className={cn(
            "focus-visible:ring-ring/50 block min-w-0 truncate rounded-xs outline-none focus-visible:ring-2",
            className,
          )}
          onPointerDown={(event) => {
            onPointerDown?.(event);
            if (event.pointerType === "touch") {
              setIsOverflowing(checkOverflow(textRef.current));
            }
          }}
          {...props}
        >
          {children}
        </span>
      </TooltipTrigger>
      {isOverflowing ? (
        <TooltipContent side={side} sideOffset={4} className={cn("max-w-xs break-words", contentClassName)}>
          {content}
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}
