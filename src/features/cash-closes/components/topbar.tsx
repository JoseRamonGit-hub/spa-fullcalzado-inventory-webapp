import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import type { CalendarDateRange } from "@/types";

type TopbarProps = CalendarDateRange & {
  onRangeChange: (value: CalendarDateRange) => void;
};

export function Topbar({ from, to, onRangeChange }: TopbarProps) {
  return (
    <header className="topbar-height bg-background flex shrink-0 items-center justify-between gap-2 border-b px-3 md:px-4">
      <BusinessModuleTitle title="Cierres de Caja" />
      <DateRangeFilter
        title="Rango de fechas de cierres"
        from={from}
        to={to}
        onChange={onRangeChange}
        placeholder="Filtrar por fechas"
      />
    </header>
  );
}
