import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import casheaLogo from "@/assets/cashea_logos/cashea_logo_512x512.webp";
import type { CasheaOrderFormApi } from "../hooks/use-cashea-order-form";
import { CasheaOrderFields, CasheaOrderNotices } from "./cashea-order-fields";
import { PasteCasheaSummaryButton } from "./paste-cashea-summary-button";

type CasheaOrderSectionProps = {
  title: string;
  showLogo?: boolean;
  orderForm: CasheaOrderFormApi;
  titleId?: string;
  className?: string;
  saleTotalMismatchNotice?: ReactNode;
  action?: ReactNode;
  showFields?: boolean;
  disabled?: boolean;
  children?: ReactNode;
};

export function CasheaOrderSection({
  title,
  showLogo = true,
  orderForm,
  titleId,
  className,
  saleTotalMismatchNotice,
  action,
  showFields = true,
  disabled = false,
  children,
}: CasheaOrderSectionProps) {
  const defaultTitleId = useId();
  const headingId = titleId ?? defaultTitleId;
  const noticeRef = useRef<HTMLDivElement>(null);
  const [editingSnapshot, setEditingSnapshot] = useState<CasheaOrderFormApi["evaluation"] | null>(null);
  const noticeEvaluation = editingSnapshot ?? orderForm.evaluation;
  const { sumError, saleTotalMismatch, orderTotalUsd } = noticeEvaluation;
  const showDifference = saleTotalMismatch && orderTotalUsd !== null;
  useEffect(() => {
    if (showFields && (sumError || showDifference)) {
      noticeRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [showFields, sumError, showDifference]);

  return (
    <section aria-labelledby={headingId} className={`@container ${className ?? ""}`}>
      <div
        className={
          showLogo
            ? "relative grid grid-cols-[auto_1fr_auto] items-center gap-2 @sm:flex"
            : "relative flex items-center gap-2"
        }
      >
        {showLogo && <img src={casheaLogo} alt="" className="size-7 shrink-0 rounded-md" />}
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="text-sm leading-none font-semibold">
            {title}
          </h3>
        </div>
        {showFields && (
          <div className={action ? "col-span-3 row-start-2 @sm:contents" : "contents"}>
            <PasteCasheaSummaryButton orderForm={orderForm} disabled={disabled} />
          </div>
        )}
        {action}
      </div>

      {showFields && (
        <div
          className="pt-3"
          onFocusCapture={() => setEditingSnapshot(orderForm.evaluation)}
          onBlurCapture={() => setEditingSnapshot(null)}
        >
          {(sumError || showDifference) && (
            <div ref={noticeRef} className="mb-2 space-y-1">
              <CasheaOrderNotices
                orderForm={orderForm}
                evaluation={noticeEvaluation}
                saleTotalMismatchNotice={saleTotalMismatchNotice}
              />
            </div>
          )}
          <CasheaOrderFields orderForm={orderForm} disabled={disabled} showNotices={false} />
        </div>
      )}

      {children}
    </section>
  );
}
