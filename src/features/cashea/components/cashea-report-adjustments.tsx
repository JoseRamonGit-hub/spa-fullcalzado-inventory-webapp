import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import type { CasheaAdjustmentKey } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";
import { adjustmentLabels, signedAdjustment } from "../cashea-report-adjustments";
import type { CasheaReconciliationResult } from "../reconcile-cashea-weekly-report";

type Props = {
  reconciliation: CasheaReconciliationResult;
  note: string;
  onNoteChange: (value: string) => void;
  onChange: (keys: CasheaAdjustmentKey[]) => void;
  disabled: boolean;
};

export function CasheaReportAdjustments({ reconciliation, note, onNoteChange, onChange, disabled }: Props) {
  const { availableAdjustments, appliedAdjustments, originalNetUsd, counts, netDifferenceUsd, isMultiBusiness } =
    reconciliation;
  const partial = counts.collectible !== counts.totalInReport && !reconciliation.previouslyCollectedUsd;
  const selected = appliedAdjustments.map((item) => item.key);
  return (
    <section aria-label="Excepciones del reporte" className="bg-card space-y-3 rounded-xl border p-3 shadow-xs sm:p-5">
      <div>
        <h3 className="text-sm font-semibold">Excepciones del reporte</h3>
        <p className="text-muted-foreground mt-1 text-xs">
          {partial
            ? "Para aplicar estos ajustes debes incluir todas las órdenes del reporte."
            : "Selecciona los importes del Excel que correspondan a este depósito. Las órdenes conservarán sus importes."}
          {reconciliation.previouslyCollectedUsd > 0 && " Se descontaron los ajustes de los depósitos ya cobrados."}
          {isMultiBusiness &&
            !partial &&
            " La retención se reparte según el IVA de cada negocio y los demás ajustes según el neto original."}
        </p>
      </div>
      <div className="divide-y border-y">
        {availableAdjustments.map(({ key, amountUsd }) => (
          <label
            key={key}
            className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm has-disabled:cursor-default"
          >
            <Checkbox
              checked={selected.includes(key)}
              disabled={disabled || partial}
              onCheckedChange={(checked) =>
                onChange(checked === true ? [...selected, key] : selected.filter((k) => k !== key))
              }
            />
            <span className="flex-1">{adjustmentLabels[key]}</span>
            <span className="data-value font-medium">{signedAdjustment(amountUsd)}</span>
          </label>
        ))}
      </div>
      {selected.length > 0 && (
        <label className="block text-xs font-medium">
          Observación del ajuste (opcional)
          <Textarea
            value={note}
            maxLength={500}
            rows={2}
            className="mt-1.5 min-h-16 text-sm"
            onChange={(e) => onNoteChange(e.target.value)}
          />
        </label>
      )}
      <dl aria-live="polite" className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-xs">
        <div className="flex gap-2">
          <dt className="text-muted-foreground">Neto original</dt>
          <dd className="data-value">{formatCurrencyUSD(originalNetUsd)}</dd>
        </div>
        {reconciliation.previouslyCollectedUsd > 0 && (
          <div className="flex gap-2">
            <dt>Ya cobrado</dt>
            <dd className="data-value">{formatCurrencyUSD(reconciliation.previouslyCollectedUsd)}</dd>
          </div>
        )}
        <div className="flex gap-2 font-medium">
          <dt>Diferencia pendiente</dt>
          <dd className="data-value">{signedAdjustment(netDifferenceUsd)}</dd>
        </div>
      </dl>
    </section>
  );
}
