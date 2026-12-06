import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import {
  filterStateClassName,
  filterToggleItemClassName,
  filterTriggerClassName,
} from "@/components/ui/filter-control";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import { cn } from "@/lib/utils";
import type { CalendarDateRange } from "@/types";
import { formatInteger } from "@/utils/formatters";
import {
  casheaStatusFilterLabels,
  casheaStatusFilters,
  getCasheaDefaultPeriodLabel,
  isCasheaStatusFilter,
  type CasheaStatusFilter,
} from "../cashea-constants";

type TopbarProps = {
  onlyOrder: boolean;
  onClearFilters: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  status: CasheaStatusFilter;
  statusCounts?: Record<CasheaStatusFilter, number>;
  from?: string;
  to?: string;
  onStatusChange: (status: CasheaStatusFilter) => void;
  onRangeChange: (range: CalendarDateRange) => void;
};

export function Topbar({
  onlyOrder,
  onClearFilters,
  search,
  onSearchChange,
  status,
  statusCounts,
  from,
  to,
  onStatusChange,
  onRangeChange,
}: TopbarProps) {
  return (
    <header className="bg-background flex shrink-0 flex-col gap-2 border-b px-3 py-2 md:h-(--topbar-height) md:flex-row md:items-center md:justify-between md:px-4 md:py-0">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:flex-1 md:flex-nowrap md:gap-4">
        <BusinessModuleTitle title="Cashea" />
        {!onlyOrder && (
          <div className="bg-card min-w-32 flex-1 rounded-md md:max-w-xs md:min-w-0">
            <InputGroup className="h-8">
              <InputGroupInput
                placeholder="Buscar orden o factura…"
                aria-label="Buscar por número de orden o de factura"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                className="border-0 text-sm md:text-xs"
              />
              <InputGroupAddon align="inline-end">
                <Search className="size-4 md:size-3.5" aria-hidden="true" />
              </InputGroupAddon>
            </InputGroup>
          </div>
        )}
        {onlyOrder && (
          <Button
            variant="outline"
            className={cn(filterTriggerClassName, filterStateClassName(false), "ml-auto shrink-0")}
            onClick={onClearFilters}
          >
            Volver a la lista de órdenes
          </Button>
        )}
      </div>

      {!onlyOrder && (
        <div className="flex w-full min-w-0 flex-col gap-2 md:w-auto md:flex-row md:items-center md:gap-1.5">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={status}
            onValueChange={(value) => {
              if (isCasheaStatusFilter(value)) onStatusChange(value);
            }}
            aria-label="Estado de la cuenta por cobrar"
            className="bg-card grid w-full min-w-0 grid-cols-2 md:flex md:w-auto"
          >
            {casheaStatusFilters.map((value) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className={cn("group/status h-8 min-w-0 gap-1.5 px-2.5", filterToggleItemClassName)}
              >
                {casheaStatusFilterLabels[value]}
                {statusCounts ? (
                  <span className="text-muted-foreground group-data-[state=on]/status:text-primary shrink-0 text-[11px] font-medium tabular-nums">
                    {formatInteger(statusCounts[value])}
                  </span>
                ) : null}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <DateRangeFilter
            title="Rango de fechas de venta"
            from={from}
            to={to}
            placeholder={getCasheaDefaultPeriodLabel(status)}
            onChange={onRangeChange}
            compactEmptyOnMobile
          />
        </div>
      )}
    </header>
  );
}
