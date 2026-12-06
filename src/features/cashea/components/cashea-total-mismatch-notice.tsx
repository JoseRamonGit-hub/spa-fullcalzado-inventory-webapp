import { useId } from "react";
import { TriangleAlert } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD } from "@/utils/formatters";
import { roundCents } from "@/utils/money";

type CasheaTotalMismatchNoticeProps = {
  orderTotalUsd: number;
  saleTotalUsd: number;
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * Aviso y confirmación compartidos cuando el total de la Orden Cashea difiere del total de la Venta.
 * Usado en `CasheaOrderFormCard` (asociar/ajustar) y en `ConfirmSaleDialog` (venta nueva).
 */
export function CasheaTotalMismatchNotice({
  orderTotalUsd,
  saleTotalUsd,
  confirmed,
  onConfirmedChange,
  disabled = false,
  className,
}: CasheaTotalMismatchNoticeProps) {
  const confirmationId = useId();
  const differenceUsd = roundCents(Math.abs(orderTotalUsd - saleTotalUsd));

  return (
    <div className={cn("bg-warning/10 flex flex-col gap-2 rounded-md px-3 py-2", className)}>
      <p className="text-warning-foreground dark:text-warning flex gap-2 text-xs leading-snug">
        <TriangleAlert className="text-warning mt-px size-4 shrink-0" aria-hidden="true" />
        <span>
          El total de la orden (<strong>{formatCurrencyUSD(orderTotalUsd)}</strong>) difiere del total de la venta (
          <strong>{formatCurrencyUSD(saleTotalUsd)}</strong>) por <strong>{formatCurrencyUSD(differenceUsd)}</strong>.
          Verifícalo en el panel de Cashea antes de confirmar.
        </span>
      </p>
      <Field orientation="horizontal" className="w-auto pl-6">
        <Checkbox
          id={confirmationId}
          checked={confirmed}
          onCheckedChange={(checked) => onConfirmedChange(checked === true)}
          disabled={disabled}
        />
        <FieldLabel htmlFor={confirmationId} className="text-xs font-medium">
          Confirmo el total de la Orden Cashea
        </FieldLabel>
      </Field>
    </div>
  );
}
