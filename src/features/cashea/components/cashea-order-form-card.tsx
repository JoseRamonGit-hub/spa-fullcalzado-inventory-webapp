import type { ConfirmableCasheaOrderFormApi } from "../hooks/useCasheaOrderForm";
import { CasheaOrderSection } from "./cashea-order-section";
import { CasheaTotalMismatchNotice } from "./cashea-total-mismatch-notice";

type CasheaOrderFormCardProps = {
  orderForm: ConfirmableCasheaOrderFormApi;
  disabled: boolean;
  showLogo?: boolean;
  editableCoupon?: boolean;
};

export function CasheaOrderFormCard({
  orderForm,
  disabled,
  showLogo,
  editableCoupon = true,
}: CasheaOrderFormCardProps) {
  const { orderTotalUsd } = orderForm.evaluation;
  const { saleTotalUsd } = orderForm;

  return (
    <CasheaOrderSection
      title="Datos de la orden"
      showLogo={showLogo}
      orderForm={orderForm}
      disabled={disabled}
      editableCoupon={editableCoupon}
      saleTotalMismatchNotice={
        orderTotalUsd !== null && saleTotalUsd !== null ? (
          <CasheaTotalMismatchNotice
            orderTotalUsd={orderTotalUsd}
            saleTotalUsd={saleTotalUsd}
            confirmed={orderForm.isOrderTotalConfirmed}
            onConfirmedChange={orderForm.setIsOrderTotalConfirmed}
            disabled={disabled}
          />
        ) : undefined
      }
    />
  );
}
