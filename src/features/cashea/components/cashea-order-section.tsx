import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { getCasheaOrderNoticeKind } from "../cashea-order-draft";
import type { CasheaOrderFormApi } from "../hooks/useCasheaOrderForm";
import { CasheaLogoIcon } from "./cashea-logo-icon";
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
  /** Ver `CasheaOrderFields`. */
  editableCoupon?: boolean;
};

function isEditableTextInput(target: EventTarget): boolean {
  return target instanceof HTMLInputElement && target.type !== "checkbox" && target.type !== "radio";
}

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
  editableCoupon = false,
}: CasheaOrderSectionProps) {
  const defaultTitleId = useId();
  const headingId = titleId ?? defaultTitleId;
  const noticeRef = useRef<HTMLDivElement>(null);
  const [editingSnapshot, setEditingSnapshot] = useState<CasheaOrderFormApi["evaluation"] | null>(null);
  const noticeEvaluation = editingSnapshot ?? orderForm.evaluation;
  const hasCouponField = editableCoupon && orderForm.isCouponFieldOpen;
  const showNoticeBanner = getCasheaOrderNoticeKind(orderForm, noticeEvaluation, hasCouponField) !== null;

  useEffect(() => {
    if (showFields && showNoticeBanner) {
      noticeRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [showFields, showNoticeBanner]);

  return (
    <section aria-labelledby={headingId} className={cn("@container", className)}>
      <div
        className={
          showLogo
            ? "relative grid grid-cols-[auto_1fr_auto] items-center gap-2 @sm:flex"
            : "relative flex items-center gap-2"
        }
      >
        {showLogo && <CasheaLogoIcon className="size-7 rounded-md" />}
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
          onFocusCapture={(event) => {
            // Congela la banda de avisos solo mientras se escribe en un input, no al pulsar botones o casillas internas.
            if (isEditableTextInput(event.target)) {
              setEditingSnapshot(orderForm.evaluation);
            } else {
              setEditingSnapshot(null);
            }
          }}
          onBlurCapture={() => setEditingSnapshot(null)}
        >
          {showNoticeBanner && (
            <div ref={noticeRef} className="mb-2 space-y-1">
              <CasheaOrderNotices
                orderForm={orderForm}
                evaluation={noticeEvaluation}
                hasCouponField={hasCouponField}
                saleTotalMismatchNotice={saleTotalMismatchNotice}
              />
            </div>
          )}
          <CasheaOrderFields orderForm={orderForm} disabled={disabled} editableCoupon={editableCoupon} />
        </div>
      )}
    </section>
  );
}
