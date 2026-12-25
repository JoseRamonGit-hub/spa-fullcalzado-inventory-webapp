import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD, formatExchangeRate } from "@/utils/formatters";
import { CASHEA_VES_INPUT_PROPS, type CasheaDepositPreview } from "./cashea-deposit-draft";
import type { CasheaDepositFormController } from "./use-cashea-deposit-form";
import { CasheaDetails } from "../shared/cashea-details";
import { CasheaDialogSummary, type CasheaDialogSummaryRow } from "../shared/cashea-dialog-summary";

type CasheaDepositFormFieldsProps = {
  depositForm: CasheaDepositFormController;
  disabled: boolean;
  collapseOptionalFields?: boolean;
  className?: string;
};

export function CasheaDepositFormFields({
  depositForm,
  disabled,
  className,
  collapseOptionalFields,
}: CasheaDepositFormFieldsProps) {
  const { form, fieldOptions, today } = depositForm;
  const optionalFields = (
    <>
      <form.AppField {...fieldOptions("appliedRate")}>
        {(field) => (
          <field.NumberField
            label="Tasa aplicada"
            placeholder="Opcional"
            decimalScale={4}
            {...CASHEA_VES_INPUT_PROPS}
          />
        )}
      </form.AppField>
      <form.AppField {...fieldOptions("reference")}>
        {(field) => (
          <field.TextField label="Referencia" placeholder="Opcional" autoComplete="off" compact className="text-sm" />
        )}
      </form.AppField>
    </>
  );

  return (
    <fieldset disabled={disabled} className={cn("grid min-w-0 grid-cols-2 items-start gap-3", className)}>
      <form.AppField {...fieldOptions("receivedVes")}>
        {(field) => (
          <field.NumberField
            label="Bolívares recibidos"
            placeholder="0.00"
            decimalScale={2}
            {...CASHEA_VES_INPUT_PROPS}
          />
        )}
      </form.AppField>

      <form.AppField {...fieldOptions("depositDate")}>
        {(field) => <field.TextField label="Fecha del depósito" type="date" max={today} compact className="text-sm" />}
      </form.AppField>

      {collapseOptionalFields ? (
        <CasheaDetails
          icon={SlidersHorizontal}
          label="Tasa aplicada y referencia"
          note={<span className="text-muted-foreground text-xs font-normal">Opcionales</span>}
          className="col-span-full"
          open={Boolean(form.options.defaultValues?.appliedRate != null || form.options.defaultValues?.reference)}
        >
          <div className={cn("grid gap-3 pt-2", className)}>{optionalFields}</div>
        </CasheaDetails>
      ) : (
        optionalFields
      )}
    </fieldset>
  );
}

export function CasheaDepositPreviewSummary({ preview }: { preview: CasheaDepositPreview }) {
  if (preview.receivedVes === null) return null;

  const previewRows: CasheaDialogSummaryRow[] = [
    { label: "Tasa implícita", value: preview.impliedRate === null ? "—" : formatExchangeRate(preview.impliedRate) },
  ];

  if (preview.receivedUsd !== null && preview.differenceUsd !== null) {
    previewRows.push(
      { label: "Equivalente recibido", value: formatCurrencyUSD(preview.receivedUsd) },
      {
        label: "Diferencia entre lo esperado y lo recibido",
        value: (
          <span className={cn(preview.hasDiscrepancy && "bg-warning/20 text-warning-foreground rounded-sm px-1")}>
            {formatCurrencyUSD(Math.abs(preview.differenceUsd))}
            {preview.differenceUsd > 0 && " de menos"}
            {preview.differenceUsd < 0 && " de más"}
          </span>
        ),
        isKey: true,
      },
    );
  }

  return <CasheaDialogSummary label="Vista previa del depósito" rows={previewRows} />;
}
