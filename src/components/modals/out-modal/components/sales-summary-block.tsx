import { useId } from "react";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { NumericInput } from "@/components/ui/numeric-input";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";

type SalesSummaryBlockProps = {
  exchangeRate: ModalExchangeRate;
  productsTotalUsd: number;
  surchargeUsd: number | null;
  onSurchargeUsdChange: (value: number | null) => void;
  totalAmountUsd: number;
  totalAmountVes: number;
  surchargeDisabled?: boolean;
};

export function SalesSummaryBlock({
  exchangeRate,
  productsTotalUsd,
  surchargeUsd,
  onSurchargeUsdChange,
  totalAmountUsd,
  totalAmountVes,
  surchargeDisabled = false,
}: SalesSummaryBlockProps) {
  const surchargeInputId = useId();

  return (
    <section
      aria-label="Resumen de cobro"
      className="bg-card flex flex-col justify-between gap-2.5 rounded-md border p-3 md:h-72 md:p-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="operational-label text-muted-foreground">Resumen de cobro</p>
        <p className="text-muted-foreground text-[11px] font-medium tabular-nums">
          Tasa: <span className="text-foreground/80">{exchangeRate.isLoading ? "..." : exchangeRate.displayValue}</span>
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-muted-foreground">Subtotal productos</span>
          <span className="data-value font-medium">{formatCurrencyUSD(productsTotalUsd)}</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <label htmlFor={surchargeInputId} className="text-muted-foreground text-xs">
            Recargo USD
          </label>
          <NumericInput
            id={surchargeInputId}
            value={surchargeUsd}
            onValueChange={onSurchargeUsdChange}
            decimalScale={2}
            placeholder="0.00"
            disabled={surchargeDisabled}
            className="h-9 w-24 text-right text-xs"
          />
        </div>
      </div>

      <div className="border-border/70 flex flex-col gap-2 border-t pt-2.5">
        <div className="min-w-0">
          <p className="operational-label text-muted-foreground">Total USD</p>
          <p className="mt-0.5 text-xl font-bold tabular-nums md:text-2xl">{formatCurrencyUSD(totalAmountUsd)}</p>
        </div>

        <div className="border-border/70 flex items-baseline justify-between gap-2 border-t pt-2">
          <span className="operational-label text-muted-foreground">Total Bs</span>
          <OverflowTooltip className="text-foreground/75 text-xs font-semibold tabular-nums md:text-sm">
            {exchangeRate.isReady ? formatCurrencyVES(totalAmountVes) : "—"}
          </OverflowTooltip>
        </div>
      </div>
    </section>
  );
}
