import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CasheaBadgedLogo } from "../shared/cashea-logo-icon";
import { CasheaStepProgress } from "../shared/cashea-step-progress";

const REPORT_STEPS = [
  { id: "report", label: "Reporte" },
  { id: "reconcile", label: "Conciliación" },
  { id: "deposit", label: "Depósito" },
] as const;

type CasheaWeeklyReportStepProps = {
  step: (typeof REPORT_STEPS)[number]["id"] | "collected";
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
};

function focusStepHeading(heading: HTMLHeadingElement | null) {
  heading?.focus({ preventScroll: true });
}

export function CasheaWeeklyReportStep({ step, title, subtitle, action, children }: CasheaWeeklyReportStepProps) {
  const headingId = useId();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-4 pb-8 md:px-4 md:pt-5">
      {step !== "collected" && <CasheaStepProgress steps={REPORT_STEPS} current={step} />}
      <section
        aria-labelledby={headingId}
        className={cn(
          "mx-auto mt-4 flex w-full flex-col gap-4 sm:mt-5",
          step === "reconcile" || step === "collected" ? "max-w-4xl" : "max-w-2xl",
        )}
      >
        <div className="flex items-center gap-2 px-1 sm:gap-3">
          <CasheaBadgedLogo logoClassName="max-sm:size-8" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2
              id={headingId}
              tabIndex={-1}
              ref={focusStepHeading}
              className="font-heading text-base leading-tight font-semibold tracking-tight outline-none sm:text-lg"
            >
              {title}
            </h2>
            {subtitle}
          </div>
          {action}
        </div>
        {children}
      </section>
    </div>
  );
}
