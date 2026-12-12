import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CasheaBadgedLogo } from "./cashea-logo-icon";
import { CasheaStepProgress } from "./cashea-step-progress";

const REPORT_STEPS = [
  { id: "report", label: "Reporte" },
  { id: "reconcile", label: "Conciliación" },
  { id: "deposit", label: "Depósito" },
] as const;

type CasheaWeeklyReportStepProps = {
  step: (typeof REPORT_STEPS)[number]["id"];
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
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-5 pb-8 md:px-4 md:pt-8">
      <CasheaStepProgress steps={REPORT_STEPS} current={step} />
      <section
        aria-labelledby={headingId}
        className={cn(
          "bg-card mx-auto mt-4 flex w-full flex-col gap-4 rounded-xl border p-4 shadow-sm sm:mt-6 sm:gap-5 sm:p-6",
          step === "reconcile" ? "max-w-4xl" : "max-w-2xl",
        )}
      >
        <div className="flex items-center gap-3">
          <CasheaBadgedLogo />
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
