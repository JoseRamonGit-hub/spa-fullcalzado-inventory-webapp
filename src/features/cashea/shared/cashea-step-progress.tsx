import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

type CasheaStepProgressProps<Step extends string> = {
  steps: readonly { id: Step; label: string }[];
  current: Step;
  compact?: boolean;
};

export function CasheaStepProgress<Step extends string>({ steps, current, compact }: CasheaStepProgressProps<Step>) {
  const activeIndex = steps.findIndex((step) => step.id === current);

  return (
    <ol
      aria-label="Pasos del asistente"
      className={cn(
        "flex items-center",
        compact
          ? "bg-muted/30 gap-2 border-t px-4 py-1.5 text-[11px] sm:px-5"
          : "mx-auto w-full max-w-lg text-xs sm:text-[13px]",
      )}
    >
      {steps.map(({ id, label }, index) => {
        const active = index === activeIndex;
        const done = index < activeIndex;
        return (
          <li
            key={id}
            aria-current={active ? "step" : undefined}
            className={cn(
              "relative flex min-w-0 items-center gap-1.5",
              !compact && "flex-1 flex-col sm:flex-auto sm:flex-row sm:gap-2 sm:first:flex-none",
              active ? "text-primary font-semibold" : done ? "text-foreground font-medium" : "text-muted-foreground",
            )}
          >
            {index > 0 &&
              (compact ? (
                <span aria-hidden="true" className="text-border select-none">
                  /
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-3 right-[calc(50%+1.125rem)] h-px w-[calc(100%-2.25rem)] sm:static sm:mx-2 sm:flex-1",
                    index <= activeIndex ? "bg-primary/55" : "bg-border",
                  )}
                />
              ))}
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums",
                compact ? "size-4 text-[10px]" : "size-6 text-xs motion-safe:transition-colors",
                active && "bg-primary text-primary-foreground",
                active && !compact && "ring-primary/10 ring-4",
                done && "bg-primary/15 text-primary",
                !active && !done && (compact ? "bg-muted" : "bg-card border"),
              )}
            >
              {done ? <Check className={compact ? "size-2.5" : "size-3.5"} strokeWidth={3} /> : index + 1}
            </span>
            <span className="truncate">{label}</span>
            {done && <span className="sr-only">Completado</span>}
          </li>
        );
      })}
    </ol>
  );
}
