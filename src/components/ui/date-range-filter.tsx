import { useId } from "react";
import type { DateRange } from "react-day-picker";
import { CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { filterIconClassName, filterStateClassName, filterTriggerClassName } from "@/components/ui/filter-control";
import { cn } from "@/lib/utils";
import type { CalendarDateRange } from "@/types";
import {
  formatCalendarDateForBackend,
  formatCalendarRangeLabel,
  normalizeCalendarDateRange,
  parseCalendarDate,
} from "@/utils/formatters";

type DateRangeFilterProps = CalendarDateRange & {
  onChange: (range: CalendarDateRange) => void;
  title?: string;
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  disabled?: boolean;
  disabledReason?: string;
  /** En móvil, cuando no hay rango activo muestra solo el ícono para ahorrar espacio en barras densas. */
  compactEmptyOnMobile?: boolean;
  showPresets?: boolean;
};

export function DateRangeFilter({
  from,
  to,
  onChange,
  title = "Filtrar por fechas",
  placeholder = "Filtrar por fechas",
  className,
  wrapperClassName,
  disabled = false,
  disabledReason,
  compactEmptyOnMobile = false,
  showPresets = true,
}: DateRangeFilterProps) {
  const disabledReasonId = useId();
  const normalized = normalizeCalendarDateRange({ from, to });
  const hasRange = Boolean(normalized.from || normalized.to);
  const isActive = hasRange && !disabled;

  const selected: DateRange | undefined = isActive
    ? { from: parseCalendarDate(normalized.from), to: parseCalendarDate(normalized.to) }
    : undefined;

  const displayLabel = isActive ? formatCalendarRangeLabel(normalized.from, normalized.to, placeholder) : placeholder;
  const triggerLabel = disabled
    ? `${placeholder}. ${disabledReason ?? "No disponible"}`
    : isActive
      ? `Cambiar rango de fechas. Rango seleccionado: ${displayLabel}`
      : `${placeholder}. Elegir rango`;

  return (
    <div className={cn("relative inline-flex min-w-0", wrapperClassName)}>
      <DateRangePicker
        title={title}
        selected={selected}
        disabled={disabled}
        showPresets={showPresets}
        onApply={({ from: nextFrom, to: nextTo }) =>
          onChange({
            from: formatCalendarDateForBackend(nextFrom),
            to: formatCalendarDateForBackend(nextTo),
          })
        }
        trigger={
          <Button
            type="button"
            variant="outline"
            className={cn(
              filterTriggerClassName,
              // El botón base fija el padding con has-[>svg]; hay que vencerlo ahí para dejar sitio a la ✕.
              isActive && "pe-9 has-[>svg]:pe-9",
              filterStateClassName(isActive),
              className,
            )}
            aria-label={triggerLabel}
            aria-describedby={disabled && disabledReason ? disabledReasonId : undefined}
            disabled={disabled}
            title={disabled ? disabledReason : undefined}
          >
            <CalendarDays data-icon="inline-start" aria-hidden="true" className={filterIconClassName(isActive)} />
            <span className={cn("max-w-48 truncate", compactEmptyOnMobile && !isActive && "max-md:sr-only")}>
              {displayLabel}
            </span>
          </Button>
        }
      />
      {isActive ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground absolute end-0.5 top-1/2 -translate-y-1/2"
          aria-label="Limpiar filtro de fecha"
          onClick={() => onChange({})}
        >
          <X data-icon="inline-start" aria-hidden="true" />
        </Button>
      ) : null}
      {disabled && disabledReason ? (
        <span id={disabledReasonId} className="sr-only">
          {disabledReason}
        </span>
      ) : null}
    </div>
  );
}
