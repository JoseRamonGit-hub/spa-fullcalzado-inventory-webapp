import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTableFooter } from "@/components/ui/data-table-footer";
import type { CasheaOrder } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { sumCasheaOrders } from "../data/cashea-receivables";

type CasheaListFooterProps = {
  selectedOrders: readonly CasheaOrder[];
  onClearSelection: () => void;
  onRegisterDeposit: () => void;
};

/**
 * Pie de selección de la lista: solo aparece cuando hay órdenes seleccionadas para Registrar depósito.
 */
export function CasheaListFooter({ selectedOrders, onClearSelection, onRegisterDeposit }: CasheaListFooterProps) {
  if (selectedOrders.length === 0) return null;

  const totals = sumCasheaOrders(selectedOrders);
  const noun = totals.count === 1 ? "orden seleccionada" : "órdenes seleccionadas";

  return (
    <DataTableFooter variant="selection" aria-label="Órdenes seleccionadas">
      <p className="min-w-0 truncate" aria-live="polite">
        <span className="font-semibold tabular-nums">{formatInteger(totals.count)}</span> {noun}
        <span aria-hidden="true" className="text-muted-foreground/60 px-1.5">
          ·
        </span>
        <span className="text-muted-foreground">Neto esperado </span>
        <span className="data-value text-foreground font-semibold">{formatCurrencyUSD(totals.expectedNetUsd)}</span>
      </p>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" className="max-md:hidden" onClick={onClearSelection}>
          Quitar selección
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          aria-label="Quitar selección"
          onClick={onClearSelection}
        >
          <X aria-hidden="true" />
        </Button>
        <Button size="sm" onClick={onRegisterDeposit}>
          Registrar depósito
        </Button>
      </div>
    </DataTableFooter>
  );
}
