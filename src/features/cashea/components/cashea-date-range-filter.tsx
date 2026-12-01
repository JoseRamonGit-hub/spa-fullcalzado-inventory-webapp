import type { DateRange } from "react-day-picker";
import { CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";

import { filterIconClassName, filterStateClassName, filterTriggerClassName } from "@/components/ui/filter-control";
import { cn } from "@/lib/utils";
import type { CalendarDateRange } from "@/types";
import { formatCalendarDateForBackend, formatCalendarRangeLabel } from "@/utils/formatters";
import { isCalendarDate } from "../cashea-receivables";

type CasheaDateRangeFilterProps = CalendarDateRange & {
  placeholder: string;
  onChange: (range: CalendarDateRange) => void;
};

function toLocalDate(dateString: string | undefined) {
  if (!isCalendarDate(dateString)) return undefined;

  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function CasheaDateRangeFilter({ from, to, placeholder, onChange }: CasheaDateRangeFilterProps) {
  const hasRange = isCalendarDate(from) || isCalendarDate(to);
  const selected: DateRange | undefined = hasRange ? { from: toLocalDate(from), to: toLocalDate(to) } : undefined;
  const label = formatCalendarRangeLabel(from, to, placeholder);

  return (
    <div className="relative inline-flex min-w-0">
      <DateRangePicker
        title="Rango de fechas de venta"
        selected={selected}
        onApply={({ from, to }) =>
          onChange({ from: formatCalendarDateForBackend(from), to: formatCalendarDateForBackend(to) })
        }
        trigger={
          <Button
            variant="outline"
            className={cn(filterTriggerClassName, hasRange && "pe-9", filterStateClassName(hasRange))}
            aria-label={hasRange ? `Cambiar rango de fechas. Rango seleccionado: ${label}` : `${label}. Elegir rango`}
          >
            <CalendarDays data-icon="inline-start" aria-hidden="true" className={filterIconClassName(hasRange)} />
            {/* En móvil, sin rango elegido basta el ícono: el periodo por defecto ya lo nombra el aria-label. */}
            <span className={cn("max-w-48 truncate", !hasRange && "max-md:sr-only")}>{label}</span>
          </Button>
        }
      />
      {hasRange ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground absolute end-0.5 top-1/2 -translate-y-1/2"
          aria-label="Limpiar rango de fechas"
          onClick={() => onChange({})}
        >
          <X data-icon="inline-start" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
