import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { StockAlertCriteria } from "./stock-alert-criteria";
import { Search } from "lucide-react";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { filterControlTextClassName, filterStateClassName } from "@/components/ui/filter-control";
import { BusinessModuleTitle } from "@/features/business";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CalendarDateRange, ProductStockAlertType } from "@/types";
import { cn } from "@/lib/utils";
import type { Ref } from "react";

type TopbarProps = CalendarDateRange & {
  search: string;
  onSearchChange: (value: string) => void;
  onRangeChange: (value: CalendarDateRange) => void;
  stockStatus: ProductStockAlertType | undefined;
  onStockStatusChange: (value: ProductStockAlertType | undefined) => void;
  stockStatusRef?: Ref<HTMLSelectElement>;
};

export function Topbar({
  search,
  onSearchChange,
  from,
  to,
  onRangeChange,
  stockStatus,
  onStockStatusChange,
  stockStatusRef,
}: TopbarProps) {
  const dateDisabledReason = stockStatus
    ? "La fecha de creación no está disponible mientras revisas alertas de inventario."
    : undefined;

  return (
    <header className="bg-background flex shrink-0 flex-col gap-2 border-b px-3 py-2 md:h-(--topbar-height) md:flex-row md:items-center md:justify-between md:px-4 md:py-0">
      <div className="flex w-full min-w-0 items-center gap-4 md:flex-1">
        <BusinessModuleTitle title="Inventario" />
        <div className="bg-card flex-1 rounded-md md:max-w-xs">
          <InputGroup className="h-8">
            <InputGroupInput
              placeholder="Buscar por código o descripción…"
              aria-label="Buscar productos por código o descripción"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="border-0 text-sm md:text-xs"
            />
            <InputGroupAddon align="inline-end">
              <Search className="h-4 w-4 md:h-3.5 md:w-3.5" aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
        </div>
      </div>

      <div className="grid w-full shrink-0 grid-cols-2 gap-1.5 md:flex md:w-auto">
        <div className="flex min-w-0 items-center gap-1">
          <NativeSelect
            ref={stockStatusRef}
            size="sm"
            value={stockStatus ?? ""}
            onChange={(event) =>
              onStockStatusChange((event.target.value || undefined) as ProductStockAlertType | undefined)
            }
            aria-label="Estado de inventario"
            wrapperClassName="min-w-0 w-full md:w-36"
            className={cn(filterControlTextClassName, filterStateClassName(Boolean(stockStatus)))}
          >
            <NativeSelectOption value="">Todos</NativeSelectOption>
            <NativeSelectOption value="low_stock">Stock bajo</NativeSelectOption>
            <NativeSelectOption value="stagnant">Estancado</NativeSelectOption>
          </NativeSelect>
          <StockAlertCriteria status={stockStatus} />
        </div>
        <DateRangeFilter
          title="Rango de fecha de creación"
          from={from}
          to={to}
          onChange={onRangeChange}
          placeholder="Fecha de creación"
          wrapperClassName="w-full md:w-auto"
          className="w-full md:w-auto"
          disabled={Boolean(stockStatus)}
          disabledReason={dateDisabledReason}
        />
      </div>
    </header>
  );
}
