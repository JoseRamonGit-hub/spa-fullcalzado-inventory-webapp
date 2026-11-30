import type { DateRange } from "react-day-picker";
import { CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";

import {
  filterControlTextClassName,
  filterIconClassName,
  filterStateClassName,
  filterTriggerClassName,
} from "@/components/ui/filter-control";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { formatCalendarDateForBackend, formatCalendarRangeLabel } from "@/utils/formatters";
import { productHistoryPeriodLabels, type ProductHistoryPeriod } from "../product-history-filter";

type ProductHistoryPeriodFilterProps = {
  period: ProductHistoryPeriod;
  customRange: DateRange | undefined;
  onPeriodChange: (period: ProductHistoryPeriod) => void;
  onCustomRangeChange: (range: DateRange | undefined) => void;
};

export function ProductHistoryPeriodFilter({
  period,
  customRange,
  onPeriodChange,
  onCustomRangeChange,
}: ProductHistoryPeriodFilterProps) {
  const clearCustomRange = () => {
    onCustomRangeChange(undefined);
    onPeriodChange("last-30-days");
  };

  return (
    <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
      <label className="sr-only" htmlFor="product-history-period">
        Período del historial
      </label>
      <NativeSelect
        id="product-history-period"
        size="sm"
        value={period}
        aria-label="Período del historial"
        className={cn(filterControlTextClassName, filterStateClassName(period !== "last-30-days"))}
        onChange={(event) => onPeriodChange(event.target.value as ProductHistoryPeriod)}
      >
        {Object.entries(productHistoryPeriodLabels).map(([value, label]) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>

      {period === "custom" ? (
        <div className="flex min-w-0 items-center gap-1">
          <DateRangePicker
            title="Período del historial"
            selected={customRange}
            onApply={onCustomRangeChange}
            trigger={
              <Button
                variant="outline"
                size="sm"
                className={cn(filterTriggerClassName, "max-w-full", filterStateClassName(Boolean(customRange?.from)))}
                aria-label="Seleccionar rango personalizado"
              >
                <CalendarDays
                  data-icon="inline-start"
                  aria-hidden="true"
                  className={filterIconClassName(Boolean(customRange?.from))}
                />
                <span className="max-w-48 truncate">
                  {formatCalendarRangeLabel(
                    formatCalendarDateForBackend(customRange?.from),
                    formatCalendarDateForBackend(customRange?.to),
                  )}
                </span>
              </Button>
            }
          />

          {customRange?.from ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-foreground size-9 sm:size-8"
              aria-label="Limpiar rango y volver a los últimos 30 días"
              title="Limpiar rango personalizado"
              onClick={clearCustomRange}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
