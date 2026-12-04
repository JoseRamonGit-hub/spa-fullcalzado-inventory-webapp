import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { IterationCcw } from "lucide-react";
import { BusinessModuleTitle } from "@/features/business/components/business-module-title";
import type { CalendarDateRange, Return } from "@/types";
import { Constants } from "@/types/supabase";
import { returnTypeLabels } from "../return-display";

type TopbarProps = CalendarDateRange & {
  type?: Return["type"];
  hasDirectedView: boolean;
  onRangeChange: (value: CalendarDateRange) => void;
  onTypeChange: (value: Return["type"] | undefined) => void;
};

export function Topbar({ from, to, type, hasDirectedView, onRangeChange, onTypeChange }: TopbarProps) {
  return (
    <header className="bg-background flex min-h-(--topbar-height) shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 md:px-4">
      <BusinessModuleTitle title="Devoluciones">
        {hasDirectedView && (
          <span className="bg-primary/10 text-primary hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase sm:flex">
            <IterationCcw className="h-3 w-3" />
            Devolución seleccionada
          </span>
        )}
      </BusinessModuleTitle>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <NativeSelect
          size="sm"
          aria-label="Tipo de movimiento"
          value={type ?? ""}
          onChange={({ target: { value } }) =>
            onTypeChange(Constants.public.Enums.return_types.find((type) => type === value))
          }
        >
          <NativeSelectOption value="">Todos los tipos</NativeSelectOption>
          {Constants.public.Enums.return_types.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {returnTypeLabels[value].plural}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <DateRangeFilter
          title="Rango de fechas de devoluciones"
          from={from}
          to={to}
          onChange={onRangeChange}
          placeholder="Últimos 30 días"
        />
      </div>
    </header>
  );
}
