import { useEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useAppForm } from "@/hooks/form";
import { draftFieldOptions } from "@/utils/form-validators";
import {
  calculateFinancedUsd,
  EMPTY_CASHEA_ORDER_DRAFT,
  evaluateCasheaOrderDraft,
  formatDraftAmount,
  type CasheaOrderDraft,
  type CasheaOrderDraftField,
} from "../cashea-order-draft";
import type { CasheaCoupon } from "../cashea-summary/values";
import { parseCasheaSummary } from "../parse-cashea-summary";

/** Campos de los que se deriva el Monto financiado. */
const FINANCED_INPUT_FIELDS = new Set<CasheaOrderDraftField>(["totalUsd", "paidTodayUsd"]);

/**
 * Formulario de los cinco datos de una Orden Cashea, validado con las reglas de REQ-001 contra el total de la venta.
 * Cada campo se valida por separado: su error aparece al escribir en él o al salir de él, sin tocar los demás.
 * Lo usan «Registrar Venta» y los diálogos que capturan una Orden Cashea; `evaluation.order` dice si se puede confirmar.
 */
export function useCasheaOrderForm(
  saleTotalUsd: number | null,
  initialDraft = EMPTY_CASHEA_ORDER_DRAFT,
  initialCoupon: CasheaCoupon | null = null,
) {
  const form = useAppForm({
    defaultValues: { ...initialDraft, coupon: initialCoupon },
  });

  const draft = useStore(form.store, (state) => state.values);
  const [originalOrderNumber, setOriginalOrderNumber] = useState("");
  const replacingOrder = Boolean(originalOrderNumber && originalOrderNumber !== draft.orderNumber.trim());
  const evaluation = evaluateCasheaOrderDraft(
    replacingOrder ? { ...EMPTY_CASHEA_ORDER_DRAFT, orderNumber: draft.orderNumber } : draft,
    saleTotalUsd,
  );

  if (evaluation.order && draft.coupon) evaluation.order.coupon_usd = draft.coupon.amountUsd;

  function startNewOrder(next: string) {
    form.reset({ ...EMPTY_CASHEA_ORDER_DRAFT, orderNumber: next, coupon: null }, { keepDefaultValues: true });
  }

  function beginEditingOrderNumber() {
    setOriginalOrderNumber(form.state.values.orderNumber.trim());
  }

  /** Props de `form.AppField` para un campo: su validador y la validación al salir de él. */
  const fieldOptions = <TName extends CasheaOrderDraftField>(name: TName) => {
    const options = draftFieldOptions(
      name,
      () => form.state.values,
      (values) => evaluateCasheaOrderDraft(values, saleTotalUsd).fieldErrors,
    );
    return {
      ...options,
      listeners: {
        ...options.listeners,
        onChange: FINANCED_INPUT_FIELDS.has(name)
          ? () => {
              if (name === "totalUsd") form.setFieldValue("coupon", null);
              fillFinancedUsd();
            }
          : undefined,
        onBlur: (event: Parameters<typeof options.listeners.onBlur>[0]) => {
          if (name === "orderNumber") {
            if (originalOrderNumber && originalOrderNumber !== form.state.values.orderNumber.trim())
              startNewOrder(form.state.values.orderNumber);
            setOriginalOrderNumber("");
          }
          options.listeners.onBlur(event);
        },
      },
    };
  };

  // El Monto financiado se calcula como total menos Inicial; el cajero puede corregirlo después.
  function fillFinancedUsd() {
    const { totalUsd, paidTodayUsd } = form.state.values;
    const financedUsd = calculateFinancedUsd(totalUsd, paidTodayUsd);
    if (financedUsd !== null) form.setFieldValue("financedUsd", financedUsd);
  }

  /**
   * Rellena los campos que reconoce en el resumen pegado del panel de Cashea; los demás conservan lo que el cajero
   * escribió, sin recalcular el Monto financiado (el parser ya lo deriva cuando puede). Nada se envía: el cajero revisa
   * y confirma. El texto solo se analiza, no se guarda.
   */
  function fillFromSummary(text: string) {
    const summary = parseCasheaSummary(text);
    const current = form.state.values;
    const differentOrder =
      summary.orderNumber !== null && current.orderNumber.trim() && summary.orderNumber !== current.orderNumber.trim();
    const differentInvoiceOnly =
      summary.orderNumber === null &&
      summary.invoiceNumber !== null &&
      current.invoiceNumber.trim() &&
      summary.invoiceNumber !== current.invoiceNumber.trim();
    if (differentOrder || differentInvoiceOnly) startNewOrder(summary.orderNumber ?? "");
    const recognized: Record<CasheaOrderDraftField, string | null> = {
      orderNumber: summary.orderNumber,
      invoiceNumber: summary.invoiceNumber,
      totalUsd: formatAmount(summary.totalUsd),
      paidTodayUsd: formatAmount(summary.paidTodayUsd),
      financedUsd: formatAmount(summary.financedUsd),
    };
    let filled = 0;
    for (const [name, value] of Object.entries(recognized) as [CasheaOrderDraftField, string | null][]) {
      if (value === null) continue;
      form.setFieldValue(name, value, { dontRunListeners: true });
      filled++;
    }
    if (summary.totalUsd !== null || summary.coupon !== undefined) {
      form.setFieldValue("coupon", summary.coupon ?? null);
    }
    return filled;
  }

  // El tope del Monto financiado depende del total de la venta, que cambia al agregar o quitar Renglones.
  useEffect(() => {
    if (form.getFieldMeta("financedUsd")?.isTouched) void form.validateField("financedUsd", "change");
  }, [form, saleTotalUsd]);

  return {
    form,
    couponUsd: draft.coupon?.amountUsd,
    planUsd: draft.coupon?.planUsd,
    evaluation,
    fieldOptions,
    fillFromSummary,
    saleTotalUsd,
    beginEditingOrderNumber,
  };
}

const formatAmount = (usd: number | null) => (usd === null ? null : formatDraftAmount(usd));

/** Lo que devuelve `useCasheaOrderForm`; se entrega completo a `CasheaOrderFields`. */
export type CasheaOrderFormApi = ReturnType<typeof useCasheaOrderForm>;

export function useConfirmableCasheaOrderForm(
  saleTotalUsd: number | null,
  initialDraft?: CasheaOrderDraft,
  initialCoupon?: CasheaCoupon | null,
) {
  const orderForm = useCasheaOrderForm(saleTotalUsd, initialDraft, initialCoupon);
  const [confirmation, setConfirmation] = useState<{ number: string; total: number; saleTotal: number | null } | null>(
    null,
  );
  const { order, saleTotalMismatch } = orderForm.evaluation;
  const isOrderTotalConfirmed =
    !!order &&
    confirmation?.number === order.order_number &&
    confirmation.total === order.total_usd &&
    confirmation.saleTotal === saleTotalUsd;
  function setIsOrderTotalConfirmed(checked: boolean) {
    setConfirmation(
      checked && order ? { number: order.order_number, total: order.total_usd, saleTotal: saleTotalUsd } : null,
    );
  }
  const confirmedOrder = saleTotalMismatch && !isOrderTotalConfirmed ? null : order;

  return { ...orderForm, isOrderTotalConfirmed, setIsOrderTotalConfirmed, confirmedOrder };
}

export type ConfirmableCasheaOrderFormApi = ReturnType<typeof useConfirmableCasheaOrderForm>;
