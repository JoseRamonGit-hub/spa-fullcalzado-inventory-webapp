import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import type { ConfirmableCasheaOrderFormApi } from "../hooks/use-cashea-order-form";
import { CasheaOrderSection } from "./cashea-order-section";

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
  const confirmationId = useId();

  return (
    <CasheaOrderSection
      title="Datos de la orden"
      showLogo={showLogo}
      orderForm={orderForm}
      disabled={disabled}
      editableCoupon={editableCoupon}
      saleTotalMismatchNotice={
        <Field orientation="horizontal" className="bg-warning/10 rounded-md px-3 py-2">
          <Checkbox
            id={confirmationId}
            checked={orderForm.isOrderTotalConfirmed}
            onCheckedChange={(checked) => orderForm.setIsOrderTotalConfirmed(checked === true)}
            disabled={disabled}
          />
          <FieldLabel htmlFor={confirmationId} className="text-xs font-medium">
            El total no coincide con la venta. Confirmo que es correcto.
          </FieldLabel>
        </Field>
      }
    />
  );
}
