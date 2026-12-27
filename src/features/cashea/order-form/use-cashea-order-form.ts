import { useEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useAppForm } from "@/hooks/form";
import { fromCents } from "@/utils/money";
import { draftFieldOptions } from "@/utils/form-validators";
import {
  calculateFinancedUsd,
  calculateInitialCouponFromDraft,
  EMPTY_CASHEA_ORDER_DRAFT,
  evaluateCasheaOrderDraft,
  parseAmountCents,
  type CasheaOrderDraft,
  type CasheaOrderDraftField,
} from "./cashea-order-draft";
import { parseCasheaSummary } from "./parse-cashea-summary";

const FINANCED_INPUT_FIELDS = new Set<CasheaOrderDraftField>(["totalUsd", "paidTodayUsd", "couponUsd"]);

type UseCasheaOrderFormOptions = {
  initialDraft?: CasheaOrderDraft;
  resetOnOrderNumberChange?: boolean;
  saleTotalToleranceCents?: number;
  onSubmit?: () => void | Promise<void>;
};

export function useCasheaOrderForm(saleTotalUsd: number | null, options: UseCasheaOrderFormOptions = {}) {
  const {
    initialDraft = EMPTY_CASHEA_ORDER_DRAFT,
    resetOnOrderNumberChange = true,
    saleTotalToleranceCents,
    onSubmit,
  } = options;

  const form = useAppForm({
    defaultValues: {
      ...EMPTY_CASHEA_ORDER_DRAFT,
      ...initialDraft,
      isCouponFieldOpen: initialDraft.couponUsd !== null,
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
    { saleTotalToleranceCents },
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

  const fieldOptions = <TName extends CasheaOrderDraftField>(name: TName) => {
    const baseOptions = draftFieldOptions(
      name,
      () => form.state.values,
      (values) => evaluateCasheaOrderDraft(values, saleTotalUsd, { saleTotalToleranceCents }).fieldErrors,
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

  function fillFinancedUsd() {
    const { totalUsd, paidTodayUsd, initialCouponUsd } = form.state.values;
    const financedUsd = calculateFinancedUsd(totalUsd, paidTodayUsd, initialCouponUsd);
    if (financedUsd !== null) form.setFieldValue("financedUsd", financedUsd);
    return financedUsd !== null;
  }

  function fillInitialCouponUsd() {
    const initialCoupon = calculateInitialCouponFromDraft(form.state.values);
    if (initialCoupon !== form.state.values.initialCouponUsd) {
      form.setFieldValue("initialCouponUsd", initialCoupon, { dontRunListeners: true });
    }
  }

  function removeCoupon() {
    form.setFieldValue("isCouponFieldOpen", false);
    form.setFieldValue("couponUsd", null, { dontRunListeners: true });
    form.setFieldValue("initialCouponUsd", null, { dontRunListeners: true });
    fillFinancedUsd();
  }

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
    let filled = 0;
    const silent = { dontRunListeners: true };
    if (summary.orderNumber !== null) {
      form.setFieldValue("orderNumber", summary.orderNumber, silent);
      filled++;
    }
    if (summary.invoiceNumber !== null) {
      form.setFieldValue("invoiceNumber", summary.invoiceNumber, silent);
      filled++;
    }
    if (summary.totalUsd !== null) {
      form.setFieldValue("totalUsd", summary.totalUsd, silent);
      filled++;
    }
    if (summary.paidTodayUsd !== null) {
      form.setFieldValue("paidTodayUsd", summary.paidTodayUsd, silent);
      filled++;
    }
    if (summary.financedUsd !== null) {
      form.setFieldValue("financedUsd", summary.financedUsd, silent);
      filled++;
    }

    if (summary.coupon) {
      form.setFieldValue("couponUsd", summary.coupon.amountUsd, silent);
      form.setFieldValue("isCouponFieldOpen", true);
      filled++;
    }
    const hasCoupon = form.state.values.couponUsd !== null;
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

  useEffect(() => {
    if (form.getFieldMeta("financedUsd")?.isTouched) void form.validateField("financedUsd", "change");
  }, [form, saleTotalUsd]);

  const coupon = parseAmountCents(draft.couponUsd);

  return {
    form,
    note: draft.note.trim(),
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
