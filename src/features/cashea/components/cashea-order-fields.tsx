import { useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Lock, LockOpen, Plus, X } from "lucide-react";
import { InputGroupButton } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD } from "@/utils/formatters";
import { roundCents } from "@/utils/money";
import { getCasheaOrderNoticeKind } from "../cashea-order-draft";
import type { CasheaOrderFormApi } from "../hooks/useCasheaOrderForm";
import { CasheaCouponBadge } from "./cashea-order-primitives";

type CasheaOrderFieldsProps = {
  /** Lo que devuelve `useCasheaOrderForm`; su dueño lo limpia con `orderForm.form.reset()`. */
  orderForm: CasheaOrderFormApi;
  disabled?: boolean;
  /**
   * Permite escribir el cupón en «Cupón aplicado»: el campo aparece si la orden ya tiene cupón y, si no, se agrega a
   * demanda desde el Total de la orden. Sin esta opción el cupón solo llega con el resumen pegado y se muestra junto
   * al total, sin campos que rellenar.
   */
  editableCoupon?: boolean;
};

// Misma altura (32 px) que los campos de «Agregar producto» en el mismo modal.
const TEXT_INPUT_PROPS = { compact: true, autoComplete: "off", className: "h-8 text-sm" } as const;

const AMOUNT_INPUT_PROPS = {
  compact: true,
  leftAddon: "$",
  inputMode: "decimal",
  autoComplete: "off",
  placeholder: "0.00",
  groupClassName: "h-8",
  className: "text-sm tabular-nums",
} as const;

/** Los campos editables de una Orden Cashea. */
export function CasheaOrderFields({ orderForm, disabled = false, editableCoupon = false }: CasheaOrderFieldsProps) {
  const { form, fieldOptions, couponUsd } = orderForm;
  const couponBadgeId = useId();
  const financedInputRef = useRef<HTMLInputElement>(null);
  // Al agregar o quitar el cupón, el foco pasa al control que aparece en lugar del que se pulsa.
  const pendingCouponFocus = useRef<"field" | "add-button" | null>(null);
  const focusWhenMounted = (target: "field" | "add-button") => (element: HTMLElement | null) => {
    if (element && pendingCouponFocus.current === target) {
      pendingCouponFocus.current = null;
      element.focus();
    }
  };
  const [isFinancedUnlocked, setIsFinancedUnlocked] = useState(false);
  const isFinancedDisabled = disabled || !isFinancedUnlocked;
  const showCouponField = editableCoupon && orderForm.isCouponFieldOpen;
  const showCouponBadge = !showCouponField && couponUsd !== null;

  function toggleFinancedLock() {
    const nextUnlocked = !isFinancedUnlocked;
    flushSync(() => setIsFinancedUnlocked(nextUnlocked));
    if (nextUnlocked) financedInputRef.current?.focus();
  }

  return (
    <div className="@container flex flex-col gap-3">
      <fieldset
        disabled={disabled}
        className={cn(
          "grid min-w-0 grid-cols-2 items-start gap-3",
          showCouponField
            ? "@2xl:grid-cols-[1fr_1fr_minmax(10rem,1.3fr)_1fr_1fr_1fr]"
            : "@2xl:grid-cols-[1fr_1fr_minmax(13rem,1.4fr)_1fr_1fr]",
        )}
      >
        <div className="min-w-0">
          <form.AppField {...fieldOptions("orderNumber")}>
            {(field) => (
              <field.TextField
                label="N° de orden"
                placeholder="6400685"
                onFocus={orderForm.beginEditingOrderNumber}
                {...TEXT_INPUT_PROPS}
              />
            )}
          </form.AppField>
        </div>

        <div className="min-w-0">
          <form.AppField {...fieldOptions("invoiceNumber")}>
            {(field) => <field.TextField label="N° de factura" placeholder="551-000738" {...TEXT_INPUT_PROPS} />}
          </form.AppField>
        </div>

        <div className={cn("min-w-0 @2xl:col-span-1", !showCouponField && "col-span-2")}>
          <form.AppField {...fieldOptions("totalUsd")}>
            {(field) => (
              <field.TextFieldGroup
                label="Total de la orden"
                {...AMOUNT_INPUT_PROPS}
                className="text-sm font-semibold tabular-nums"
                aria-describedby={showCouponBadge ? couponBadgeId : undefined}
                rightAddon={
                  showCouponBadge ? (
                    <span id={couponBadgeId} className="pointer-events-none">
                      <CasheaCouponBadge amount={couponUsd} />
                    </span>
                  ) : (
                    editableCoupon &&
                    !showCouponField && (
                      <InputGroupButton
                        ref={focusWhenMounted("add-button")}
                        size="xs"
                        disabled={disabled}
                        className="text-muted-foreground hover:text-foreground text-xs font-medium"
                        onClick={() => {
                          pendingCouponFocus.current = "field";
                          orderForm.openCouponField();
                        }}
                      >
                        <Plus aria-hidden="true" />
                        Agregar cupón
                      </InputGroupButton>
                    )
                  )
                }
              />
            )}
          </form.AppField>
        </div>

        {showCouponField && (
          <div className="min-w-0">
            <form.AppField {...fieldOptions("couponUsd")}>
              {(field) => (
                <field.TextFieldGroup
                  label="Cupón aplicado"
                  {...AMOUNT_INPUT_PROPS}
                  ref={focusWhenMounted("field")}
                  rightAddon={
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="Quitar cupón"
                      disabled={disabled}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        pendingCouponFocus.current = "add-button";
                        orderForm.removeCoupon();
                      }}
                    >
                      <X aria-hidden="true" />
                    </InputGroupButton>
                  }
                />
              )}
            </form.AppField>
          </div>
        )}

        <div className="min-w-0">
          <form.AppField {...fieldOptions("paidTodayUsd")}>
            {(field) => (
              <field.TextFieldGroup
                label="Inicial"
                {...AMOUNT_INPUT_PROPS}
                className="text-sm font-semibold tabular-nums"
              />
            )}
          </form.AppField>
        </div>

        <div className="min-w-0">
          <form.AppField {...fieldOptions("financedUsd")}>
            {(field) => (
              <field.TextFieldGroup
                label="Monto financiado"
                {...AMOUNT_INPUT_PROPS}
                ref={financedInputRef}
                disabled={isFinancedDisabled}
                aria-description={
                  !isFinancedUnlocked ? "Se calcula a partir de los demás montos de la orden." : undefined
                }
                groupClassName={cn(
                  AMOUNT_INPUT_PROPS.groupClassName,
                  isFinancedDisabled && "border-input/50 bg-card/50 dark:bg-input/15 shadow-none",
                )}
                className={cn(
                  AMOUNT_INPUT_PROPS.className,
                  isFinancedDisabled &&
                    "placeholder:text-muted-foreground/50 disabled:text-muted-foreground disabled:opacity-100",
                )}
                rightAddon={
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={isFinancedUnlocked ? "Bloquear monto financiado" : "Desbloquear monto financiado"}
                    disabled={disabled}
                    className={isFinancedUnlocked ? "text-primary" : "text-muted-foreground"}
                    onClick={toggleFinancedLock}
                  >
                    {isFinancedUnlocked ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                  </InputGroupButton>
                }
              />
            )}
          </form.AppField>
        </div>
      </fieldset>
    </div>
  );
}

type CasheaOrderNoticesProps = {
  orderForm: CasheaOrderFormApi;
  evaluation?: CasheaOrderFormApi["evaluation"];
  hasCouponField?: boolean;
  saleTotalMismatchNotice?: ReactNode;
};

export function CasheaOrderNotices({
  orderForm,
  evaluation = orderForm.evaluation,
  hasCouponField = false,
  saleTotalMismatchNotice,
}: CasheaOrderNoticesProps) {
  const noticeKind = getCasheaOrderNoticeKind(orderForm, evaluation, hasCouponField);
  if (!noticeKind) return null;

  if (noticeKind === "hidden-coupon-error" && orderForm.couponUsd !== null) {
    return (
      <p
        role="alert"
        className="bg-destructive/8 border-destructive/60 text-foreground rounded-sm border-l-2 px-3 py-2 text-xs"
      >
        <strong className="text-destructive font-semibold">
          El cupón ({formatCurrencyUSD(orderForm.couponUsd)}) supera el total de la orden.
        </strong>{" "}
        Corrige el total o vuelve a pegar el resumen.
      </p>
    );
  }

  if (noticeKind === "sum-error" && evaluation.sumDifferenceUsd !== null) {
    return (
      <p
        role="alert"
        className="bg-destructive/8 border-destructive/60 text-foreground rounded-sm border-l-2 px-3 py-2 text-xs"
      >
        <strong className="text-destructive font-semibold">
          {evaluation.sumDifferenceUsd < 0 ? "Faltan" : "Sobran"}{" "}
          {formatCurrencyUSD(Math.abs(evaluation.sumDifferenceUsd))}.
        </strong>{" "}
        {orderForm.couponUsd !== null
          ? "La inicial y el monto financiado no cuadran con el total de la orden y su cupón."
          : "La inicial y el monto financiado deben sumar el total de la orden."}
      </p>
    );
  }

  if (saleTotalMismatchNotice) return <>{saleTotalMismatchNotice}</>;

  if (evaluation.orderTotalUsd === null || orderForm.saleTotalUsd === null) return null;
  const differenceUsd = roundCents(Math.abs(evaluation.orderTotalUsd - orderForm.saleTotalUsd));

  return (
    <p
      role="status"
      className="bg-warning/8 border-warning/50 text-warning-foreground rounded-sm border-l-2 px-3 py-2 text-xs"
    >
      <strong className="font-semibold">
        La orden es {formatCurrencyUSD(differenceUsd)}{" "}
        {evaluation.orderTotalUsd < orderForm.saleTotalUsd ? "menor" : "mayor"} que la venta.
      </strong>{" "}
      Confirma la diferencia al registrar.
    </p>
  );
}
