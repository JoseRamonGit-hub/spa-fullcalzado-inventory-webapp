import { useEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useAppForm } from "@/hooks/form";
import { fromCents } from "@/utils/money";
import { draftFieldOptions } from "@/utils/form-validators";
import {
  calculateFinancedUsd,
  EMPTY_CASHEA_ORDER_DRAFT,
  evaluateCasheaOrderDraft,
  formatDraftAmount,
  parseAmount,
  type CasheaOrderDraft,
  type CasheaOrderDraftField,
} from "../cashea-order-draft";
import { calculateInitialCouponUsd } from "../cashea-summary/order-detail";
import { parseCasheaSummary } from "../parse-cashea-summary";

/** Campos de los que se derivan el cupón de cuota inicial y el Monto financiado. */
const FINANCED_INPUT_FIELDS = new Set<CasheaOrderDraftField>(["totalUsd", "paidTodayUsd", "couponUsd"]);

export type UseCasheaOrderFormOptions = {
  initialDraft?: CasheaOrderDraft;
  /**
   * Al cambiar el N° de orden en creación/pegado se reinicia el borrador para evitar mezclar órdenes.
   * En edición (`AdjustCasheaOrderDialog`) se desactiva para permitir corregir errores tipográficos sin borrar los demás campos.
   */
  resetOnOrderNumberChange?: boolean;
  onSubmit?: () => void | Promise<void>;
};

/**
 * Formulario de los datos de una Orden Cashea, validado con las reglas de REQ-001 contra el total de la venta.
 * Cada campo se valida por separado: su error aparece al escribir en él o al salir de él, sin tocar los demás.
 * Lo usan «Registrar Venta» y los diálogos que capturan una Orden Cashea; `evaluation.order` dice si se puede confirmar.
 *
 * El cupón lo trae el resumen pegado o, donde se permite, el campo «Cupón aplicado». La parte del cupón que cubre la
 * inicial nunca la escribe el cajero: se calcula a partir del cupón, el total de la orden y la Inicial.
 */
export function useCasheaOrderForm(saleTotalUsd: number | null, options: UseCasheaOrderFormOptions = {}) {
  const { initialDraft = EMPTY_CASHEA_ORDER_DRAFT, resetOnOrderNumberChange = true, onSubmit } = options;

  const form = useAppForm({
    defaultValues: {
      ...EMPTY_CASHEA_ORDER_DRAFT,
      ...initialDraft,
      isCouponFieldOpen: Boolean(initialDraft.couponUsd.trim()),
      note: "",
    },
    onSubmit: async () => {
      await onSubmit?.();
    },
  });

  const draft = useStore(form.store, (state) => state.values);
  const [originalOrderNumber, setOriginalOrderNumber] = useState("");
  const replacingOrder =
    resetOnOrderNumberChange && Boolean(originalOrderNumber && originalOrderNumber !== draft.orderNumber.trim());
  const evaluation = evaluateCasheaOrderDraft(
    replacingOrder ? { ...EMPTY_CASHEA_ORDER_DRAFT, orderNumber: draft.orderNumber } : draft,
    saleTotalUsd,
  );

  function startNewOrder(next: string) {
    const currentNote = form.state.values.note;
    form.reset(
      { ...EMPTY_CASHEA_ORDER_DRAFT, isCouponFieldOpen: false, orderNumber: next, note: currentNote },
      { keepDefaultValues: true },
    );
  }

  function beginEditingOrderNumber() {
    if (!resetOnOrderNumberChange) return;
    setOriginalOrderNumber(form.state.values.orderNumber.trim());
  }

  /** Props de `form.AppField` para un campo: su validador y la validación al salir de él. */
  const fieldOptions = <TName extends CasheaOrderDraftField>(name: TName) => {
    const baseOptions = draftFieldOptions(
      name,
      () => form.state.values,
      (values) => evaluateCasheaOrderDraft(values, saleTotalUsd).fieldErrors,
    );
    return {
      ...baseOptions,
      validators: {
        ...baseOptions.validators,
        onChangeListenTo: name === "couponUsd" ? ["totalUsd" as const] : undefined,
      },
      listeners: {
        ...baseOptions.listeners,
        onChange: FINANCED_INPUT_FIELDS.has(name)
          ? () => {
              fillInitialCouponUsd();
              fillFinancedUsd();
            }
          : undefined,
        onBlur: (event: Parameters<typeof baseOptions.listeners.onBlur>[0]) => {
          if (name === "orderNumber" && resetOnOrderNumberChange) {
            if (originalOrderNumber && originalOrderNumber !== form.state.values.orderNumber.trim()) {
              startNewOrder(form.state.values.orderNumber);
            }
            setOriginalOrderNumber("");
          }
          baseOptions.listeners.onBlur(event);
        },
      },
    };
  };

  // El Monto financiado se actualiza cuando cambia el Total de la orden, la Inicial o el cupón.
  function fillFinancedUsd() {
    const { totalUsd, paidTodayUsd, initialCouponUsd } = form.state.values;
    const financedUsd = calculateFinancedUsd(totalUsd, paidTodayUsd, initialCouponUsd);
    if (financedUsd !== null) form.setFieldValue("financedUsd", financedUsd);
    return financedUsd !== null;
  }

  function fillInitialCouponUsd() {
    const initialCoupon = formatAmount(calculateInitialCouponFromDraft(form.state.values)) ?? "";
    if (initialCoupon !== form.state.values.initialCouponUsd) {
      form.setFieldValue("initialCouponUsd", initialCoupon, { dontRunListeners: true });
    }
  }

  function removeCoupon() {
    form.setFieldValue("isCouponFieldOpen", false);
    form.setFieldValue("couponUsd", "", { dontRunListeners: true });
    form.setFieldValue("initialCouponUsd", "", { dontRunListeners: true });
    fillFinancedUsd();
  }

  /**
   * Rellena los campos que reconoce en el resumen pegado del panel de Cashea; los demás conservan lo que el cajero
   * escribió. Calcula la parte del cupón en la inicial con los datos de la misma orden y respeta el Monto financiado que
   * trae el resumen.
   * El cajero revisa y confirma los datos. El texto solo se analiza, no se guarda.
   */
  function fillFromSummary(text: string) {
    const summary = parseCasheaSummary(text, { deriveFinanced: false });
    const current = form.state.values;
    const differentOrder =
      summary.orderNumber !== null && current.orderNumber.trim() && summary.orderNumber !== current.orderNumber.trim();
    const differentInvoiceOnly =
      summary.orderNumber === null &&
      summary.invoiceNumber !== null &&
      current.invoiceNumber.trim() &&
      summary.invoiceNumber !== current.invoiceNumber.trim();
    if (differentOrder || differentInvoiceOnly) startNewOrder(summary.orderNumber ?? "");
    const recognized = {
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

    if (summary.coupon) {
      form.setFieldValue("couponUsd", formatDraftAmount(summary.coupon.amountUsd), { dontRunListeners: true });
      form.setFieldValue("isCouponFieldOpen", true);
      filled++;
    }
    const hasCoupon = Boolean(form.state.values.couponUsd.trim());
    const changesCouponInputs = Boolean(summary.coupon || summary.paidTodayUsd !== null || summary.totalUsd !== null);
    if (hasCoupon && changesCouponInputs) fillInitialCouponUsd();

    const hasFinancedRemainder =
      summary.totalUsd !== null && summary.paidTodayUsd !== null && summary.totalUsd > summary.paidTodayUsd;
    if (
      summary.financedUsd === null &&
      (hasFinancedRemainder || (hasCoupon && changesCouponInputs)) &&
      fillFinancedUsd()
    ) {
      filled++;
    }
    return filled;
  }

  // El tope del Monto financiado depende del total de la venta, que cambia al agregar o quitar Renglones.
  useEffect(() => {
    if (form.getFieldMeta("financedUsd")?.isTouched) void form.validateField("financedUsd", "change");
  }, [form, saleTotalUsd]);

  const coupon = parseAmount(draft.couponUsd);

  return {
    form,
    note: draft.note.trim(),
    /** Cupón de la orden, cuando es un monto válido mayor a cero. */
    couponUsd: "cents" in coupon && coupon.cents > 0 ? fromCents(coupon.cents) : null,
    isCouponFieldOpen: draft.isCouponFieldOpen,
    openCouponField: () => form.setFieldValue("isCouponFieldOpen", true),
    removeCoupon,
    evaluation,
    fieldOptions,
    fillFromSummary,
    saleTotalUsd,
    beginEditingOrderNumber,
  };
}

const formatAmount = (usd: number | null) => (usd === null ? null : formatDraftAmount(usd));

/** Parte del cupón que cubre la inicial: el plan del cliente es el total de la orden menos el cupón. */
function calculateInitialCouponFromDraft({ couponUsd, paidTodayUsd, totalUsd }: CasheaOrderDraft) {
  const coupon = parseAmount(couponUsd);
  const paid = parseAmount(paidTodayUsd);
  const total = parseAmount(totalUsd);
  if (!("cents" in coupon) || !("cents" in paid) || !("cents" in total)) return null;

  return calculateInitialCouponUsd(
    fromCents(total.cents - coupon.cents),
    fromCents(paid.cents),
    fromCents(coupon.cents),
  );
}

/** Lo que devuelve `useCasheaOrderForm`; se entrega completo a `CasheaOrderFields`. */
export type CasheaOrderFormApi = ReturnType<typeof useCasheaOrderForm>;

export function useConfirmableCasheaOrderForm(saleTotalUsd: number | null, options?: UseCasheaOrderFormOptions) {
  const orderForm = useCasheaOrderForm(saleTotalUsd, options);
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
