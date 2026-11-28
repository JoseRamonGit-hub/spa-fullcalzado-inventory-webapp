import { CasheaCouponBadge } from "./cashea-coupon-badge";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { CasheaOrderFormApi } from "../hooks/use-cashea-order-form";
import { CasheaLogoIcon } from "./cashea-logo-icon";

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

// Desde 384 px los tres montos comparten fila; antes de eso el Monto financiado baja solo a la suya.
const TEXT_FIELD_CELL = "min-w-0 @sm:col-span-3 @2xl:col-span-1";
const AMOUNT_FIELD_CELL = "min-w-0 @sm:col-span-2 @2xl:col-span-1";

/** Los cinco datos de una Orden Cashea con la verificación de la suma contra el total. */
export function CasheaOrderFields({
  orderForm,
  disabled = false,
  showNotices = true,
  saleTotalMismatchNotice,
}: CasheaOrderFieldsProps) {
  const { form, fieldOptions } = orderForm;
  const planDescriptionId = useId();

  return (
    <div className="@container flex flex-col gap-3">
      {orderForm.couponUsd != null && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <CasheaCouponBadge amount={orderForm.couponUsd} />{" "}
          <span className="text-muted-foreground hidden text-xs md:inline">Cashea cubre el descuento del cliente.</span>
        </p>
      )}
      <fieldset
        disabled={disabled}
        className={cn(
          "grid min-w-0 grid-cols-2 items-start gap-3 @sm:grid-cols-6 @2xl:grid-cols-5",
          orderForm.planUsd != null && "@sm:grid-cols-2 @2xl:grid-cols-[1fr_1fr_minmax(12rem,1.3fr)_1fr_1fr]",
        )}
      >
        <div className={cn(TEXT_FIELD_CELL, orderForm.planUsd != null && "@sm:col-span-1")}>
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

        <div className={cn(TEXT_FIELD_CELL, orderForm.planUsd != null && "@sm:col-span-1")}>
          <form.AppField {...fieldOptions("invoiceNumber")}>
            {(field) => <field.TextField label="N° de factura" placeholder="551-000738" {...TEXT_INPUT_PROPS} />}
          </form.AppField>
        </div>

        <div className={cn(AMOUNT_FIELD_CELL, orderForm.planUsd != null && "col-span-2")}>
          <form.AppField {...fieldOptions("totalUsd")}>
            {(field) => (
              <field.TextFieldGroup
                label="Total de la orden"
                {...AMOUNT_INPUT_PROPS}
                aria-describedby={orderForm.planUsd != null ? planDescriptionId : undefined}
                rightAddon={
                  orderForm.planUsd != null && (
                    <span
                      id={planDescriptionId}
                      className="border-cashea-badge-border bg-cashea-badge text-cashea-badge-foreground inline-flex items-center gap-1 rounded border px-1 text-xs font-medium whitespace-nowrap tabular-nums"
                    >
                      <CasheaLogoIcon className="size-3 rounded-[3px] ring-1 ring-black/50" />
                      <span className="sr-only">Total con cupón en Cashea: </span>
                      {formatCurrencyUSD(orderForm.planUsd)}
                    </span>
                  )
                }
              />
            )}
          </form.AppField>
        </div>

        <div className={cn(AMOUNT_FIELD_CELL, orderForm.planUsd != null && "@sm:col-span-1")}>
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

        <div className={cn(AMOUNT_FIELD_CELL, "col-span-2", orderForm.planUsd != null && "col-span-1 @sm:col-span-1")}>
          <form.AppField {...fieldOptions("financedUsd")}>
            {(field) => <field.TextFieldGroup label="Monto financiado" {...AMOUNT_INPUT_PROPS} />}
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
        La inicial y el monto financiado deben sumar el total de la orden.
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
