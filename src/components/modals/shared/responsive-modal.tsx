import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { ActiveBusinessContext } from "@/features/business/components/active-business-context";

type ResponsiveModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description: string;
  headerMedia?: ReactNode;
  headerSubtitle?: ReactNode;
  headerExtra?: ReactNode;
  children: ReactNode;
  avoidCloseFromOutsideClick?: boolean;
  avoidCloseFromEsc?: boolean;
  dialogClassName?: string;
  headerClassName?: string;
  titleClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  footer: ReactNode;
};

export function ResponsiveModal({
  open,
  onOpenChange,
  title,
  description,
  headerMedia,
  headerSubtitle,
  headerExtra,
  children,
  avoidCloseFromOutsideClick,
  avoidCloseFromEsc,
  dialogClassName,
  headerClassName,
  titleClassName,
  bodyClassName,
  footerClassName,
  footer,
}: ResponsiveModalProps) {
  const isMobile = useIsMobile();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "grid grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0",
          isMobile
            ? "max-h-[90dvh] w-screen max-w-none rounded-none"
            : "max-h-[90dvh] transition-[max-width] duration-150 ease-out motion-reduce:transition-none",
          !isMobile && dialogClassName,
        )}
        animationClassName={
          isMobile
            ? "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 duration-150"
            : undefined
        }
        onInteractOutside={avoidCloseFromOutsideClick ? (e) => e.preventDefault() : undefined}
        onEscapeKeyDown={avoidCloseFromEsc ? (e) => e.preventDefault() : undefined}
      >
        <div className="border-b">
          <DialogHeader
            className={cn(
              "px-4 pt-4 pb-2.5 text-left sm:px-5",
              headerMedia && "flex-row items-center gap-3 pr-10",
              headerClassName,
            )}
          >
            {headerMedia}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DialogTitle className={cn("text-sm font-bold tracking-wide uppercase", titleClassName)}>
                {title}
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <ActiveBusinessContext />
                {headerSubtitle && (
                  <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{headerSubtitle}</span>
                )}
              </div>
              <DialogDescription className="sr-only text-xs">{description}</DialogDescription>
            </div>
          </DialogHeader>
          {headerExtra}
        </div>
        <DialogBody className={cn("min-h-0", isMobile && "px-4 py-3", bodyClassName)}>{children}</DialogBody>
        <DialogFooter className={footerClassName}>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
