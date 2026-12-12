import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type CasheaDetailsProps = {
  icon: LucideIcon;
  label: string;
  note?: ReactNode;
  open?: boolean;
  className?: string;
  children: ReactNode;
};

export function CasheaDetails({ icon: Icon, label, note, open, className, children }: CasheaDetailsProps) {
  return (
    <details className={cn("group/details", className)} open={open}>
      <summary className="text-foreground hover:bg-muted/50 focus-visible:outline-ring -mx-2 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-2 py-2 text-[13px] font-medium transition-colors focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span className="flex flex-1 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span>{label}</span>
          {note}
        </span>
        <ChevronDown
          className="text-muted-foreground size-4 shrink-0 group-open/details:rotate-180 motion-safe:transition-transform"
          aria-hidden="true"
        />
      </summary>
      <div className="pb-3">{children}</div>
    </details>
  );
}
