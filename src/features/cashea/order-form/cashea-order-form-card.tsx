import type { ConfirmableCasheaOrderFormApi } from "./use-cashea-order-form";
import { CasheaOrderSection } from "./cashea-order-section";
import { CasheaTotalMismatchNotice } from "../shared/cashea-total-mismatch-notice";

type CasheaOrderFormCardProps = {
  title?: string;
  orderForm: ConfirmableCasheaOrderFormApi;
  disabled: boolean;
  showLogo?: boolean;
  editableCoupon?: boolean;
  mismatchDescription?: string;
};

export function CasheaOrderFormCard({
  title = "Datos de la orden",
  orderForm,
  disabled,
  showLogo,
  editableCoupon = true,
  mismatchDescription,
}: CasheaOrderFormCardProps) {
  const { orderTotalUsd } = orderForm.evaluation;
  const { saleTotalUsd } = orderForm;

  return (
    <CasheaOrderSection
      title={title}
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
            description={mismatchDescription}
          />
        ) : undefined
      }
    />
  );
}
