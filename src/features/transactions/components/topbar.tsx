import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { filterStateClassName, filterTriggerClassName } from "@/components/ui/filter-control";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import { cn } from "@/lib/utils";
import type { CalendarDateRange } from "@/types";

type TopbarProps = CalendarDateRange & {
  onlySale?: boolean;
  onRangeChange: (value: CalendarDateRange) => void;
};

export function Topbar({ from, to, onlySale = false, onRangeChange }: TopbarProps) {
  return (
    <header className="topbar-height bg-background flex shrink-0 items-center justify-between gap-2 border-b px-3 md:px-4">
      <BusinessModuleTitle title="Ventas" />
      {onlySale ? (
        <Button
          asChild
          variant="outline"
          className={cn(filterTriggerClassName, filterStateClassName(false), "ml-auto shrink-0")}
        >
          <Link to="/transactions" search={{ from, to }}>
            Ver todas las ventas del período
          </Link>
        </Button>
      ) : (
        <DateRangeFilter
          title="Rango de fechas de ventas"
          from={from}
          to={to}
          onChange={onRangeChange}
          placeholder="Día de hoy"
        />
      )}
    </header>
  );
}
