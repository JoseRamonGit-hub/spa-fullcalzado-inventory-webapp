import { CasheaCouponBadge } from "./cashea-coupon-badge";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Lock, LockOpen } from "lucide-react";
import { InputGroupButton } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { CasheaOrderFormApi } from "../hooks/use-cashea-order-form";

type CasheaOrderFieldsProps = {
  /** Lo que devuelve `useCasheaOrderForm`; su dueño lo limpia con `orderForm.form.reset()`. */
  orderForm: CasheaOrderFormApi;
  disabled?: boolean;
  showNotices?: boolean;
  /**
   * Lo que aparece cuando el total de la orden difiere del de la venta. Por defecto, el aviso de que habrá que
   * confirmarlo más adelante; quien pide la confirmación en el mismo lugar pasa aquí su casilla.
   */
  saleTotalMismatchNotice?: ReactNode;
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

/** Los cinco datos de una Orden Cashea con la verificación de la suma contra el total. */
export function CasheaOrderFields({
  orderForm,
  disabled = false,
  showNotices = true,
  saleTotalMismatchNotice,
}: CasheaOrderFieldsProps) {
  const { form, fieldOptions } = orderForm;
  const planDescriptionId = useId();
  const financedInputRef = useRef<HTMLInputElement>(null);
  const initialCouponInputRef = useRef<HTMLInputElement>(null);
  const [isFinancedUnlocked, setIsFinancedUnlocked] = useState(false);
  const [isInitialCouponUnlocked, setIsInitialCouponUnlocked] = useState(false);
  const isFinancedDisabled = disabled || !isFinancedUnlocked;
  const isInitialCouponDisabled = disabled || !isInitialCouponUnlocked;

  useEffect(() => {
    if (isFinancedUnlocked) financedInputRef.current?.focus();
  }, [isFinancedUnlocked]);

  useEffect(() => {
    if (isInitialCouponUnlocked) initialCouponInputRef.current?.focus();
  }, [isInitialCouponUnlocked]);

  return (
    <div className="@container flex flex-col gap-3">
      {orderForm.couponUsd != null && (
        <div className="bg-muted/35 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <CasheaCouponBadge amount={orderForm.couponUsd} />{" "}
            <span className="text-muted-foreground hidden text-xs md:inline">
              Cashea cubre el descuento del cliente y reembolsa el cupón inicial sin comisión de adelanto.
            </span>
          </p>
          <div className="w-36 shrink-0">
            <form.AppField {...fieldOptions("initialCouponUsd")}>
              {(field) => (
                <field.TextFieldGroup
                  label="Cupón en inicial"
                  {...AMOUNT_INPUT_PROPS}
                  ref={initialCouponInputRef}
                  disabled={isInitialCouponDisabled}
                  aria-description={
                    !isInitialCouponUnlocked ? "Se calcula a partir del cupón y la inicial del plan." : undefined
                  }
                  groupClassName={cn(
                    AMOUNT_INPUT_PROPS.groupClassName,
                    isInitialCouponDisabled && "border-input/50 bg-card/50 dark:bg-input/15 shadow-none",
                  )}
                  className={cn(
                    AMOUNT_INPUT_PROPS.className,
                    isInitialCouponDisabled &&
                      "placeholder:text-muted-foreground/50 disabled:text-muted-foreground disabled:opacity-100",
                  )}
                  rightAddon={
                    <InputGroupButton
                      size="icon-xs"
                      aria-label={
                        isInitialCouponUnlocked ? "Bloquear cupón en inicial" : "Desbloquear cupón en inicial"
                      }
                      disabled={disabled}
                      className={isInitialCouponUnlocked ? "text-primary" : "text-muted-foreground"}
                      onClick={() => setIsInitialCouponUnlocked((unlocked) => !unlocked)}
                    >
                      {isInitialCouponUnlocked ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                    </InputGroupButton>
                  }
                />
              )}
            </form.AppField>
          </div>
        </div>
      )}
      <fieldset
        disabled={disabled}
        className="grid min-w-0 grid-cols-2 items-start gap-3 @2xl:grid-cols-[1fr_1fr_minmax(12rem,1.3fr)_1fr_1fr]"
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

        <div className="col-span-2 min-w-0 @2xl:col-span-1">
          <form.AppField {...fieldOptions("totalUsd")}>
            {(field) => (
              <field.TextFieldGroup
                label="Total de la orden"
                {...AMOUNT_INPUT_PROPS}
                className="text-sm font-semibold tabular-nums"
                aria-describedby={orderForm.planUsd != null ? planDescriptionId : undefined}
                rightAddon={
                  orderForm.planUsd != null && (
                    <span
                      id={planDescriptionId}
                      className="bg-cashea-badge text-cashea-badge-foreground inline-flex items-center gap-1 rounded px-1 text-xs font-medium whitespace-nowrap tabular-nums"
                    >
                      <span className="sr-only">Total con cupón en Cashea: </span>
                      {formatCurrencyUSD(orderForm.planUsd)}
                    </span>
                  )
                }
              />
            )}
          </form.AppField>
        </div>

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
                  !isFinancedUnlocked ? "Se calcula a partir del total de la orden y la inicial." : undefined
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
                    onClick={() => setIsFinancedUnlocked((unlocked) => !unlocked)}
                  >
                    {isFinancedUnlocked ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                  </InputGroupButton>
                }
              />
            )}
          </form.AppField>
        </div>
      </fieldset>

      {showNotices && <CasheaOrderNotices orderForm={orderForm} saleTotalMismatchNotice={saleTotalMismatchNotice} />}
    </div>
  );
}

export function CasheaOrderNotices({
  orderForm,
  evaluation = orderForm.evaluation,
  saleTotalMismatchNotice,
}: Pick<CasheaOrderFieldsProps, "orderForm" | "saleTotalMismatchNotice"> & {
  evaluation?: CasheaOrderFormApi["evaluation"];
}) {
  const { saleTotalUsd } = orderForm;
  const { sumError, sumDifferenceUsd, saleTotalMismatch } = evaluation;
  if (sumError && sumDifferenceUsd !== null) {
    return (
      <p
        role="alert"
        className="bg-destructive/8 border-destructive/60 text-foreground rounded-sm border-l-2 px-3 py-2 text-xs"
      >
        <strong className="text-destructive font-semibold">
          {sumDifferenceUsd < 0 ? "Faltan" : "Sobran"} {formatCurrencyUSD(Math.abs(sumDifferenceUsd))}.
        </strong>{" "}
        {orderForm.couponUsd != null
          ? "La inicial, el cupón inicial y el monto financiado deben sumar el total de la orden."
          : "La inicial y el monto financiado deben sumar el total de la orden."}
      </p>
    );
  }
  return (
    <>
      {saleTotalMismatch &&
        (saleTotalMismatchNotice ??
          (evaluation.orderTotalUsd !== null && saleTotalUsd !== null && (
            <p
              role="status"
              className="bg-warning/8 border-warning/50 text-warning-foreground rounded-sm border-l-2 px-3 py-2 text-xs"
            >
              <strong className="font-semibold">
                La orden es {formatCurrencyUSD(Math.abs(evaluation.orderTotalUsd - saleTotalUsd))}{" "}
                {evaluation.orderTotalUsd < saleTotalUsd ? "menor" : "mayor"} que la venta.
              </strong>{" "}
              Confirma la diferencia al registrar.
            </p>
          )))}
    </>
  );
}
