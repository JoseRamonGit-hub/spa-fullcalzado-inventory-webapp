import { useMovements } from "./hooks/use-movement-queries";
import { DataTable } from "@/components/ui/data-table";
import { columns } from "./columns";
import { Topbar } from "./components/topbar";
import { Route } from "@/routes/_app/movements";
import { useNavigate } from "@tanstack/react-router";
import type { CalendarDateRange } from "@/types";
import { getSingleCalendarDate } from "@/utils/formatters";

export function MovementsPage() {
  const { from, to } = Route.useSearch();
  const navigate = useNavigate({ from: "/movements" });
  const range: CalendarDateRange = { from, to };
  const hasRange = Boolean(from || to);
  const isSingleDay = Boolean(getSingleCalendarDate(range));

  const setRange = (nextRange: CalendarDateRange) => {
    navigate({ search: (prev) => ({ ...prev, from: nextRange.from, to: nextRange.to }) });
  };

  const { data: movements, isLoading, isError, isFetching, refetch } = useMovements(range);

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Topbar from={from} to={to} onRangeChange={setRange} />
      <DataTable
        columns={columns}
        paginationNoun="movimientos"
        data={movements || []}
        isLoading={isLoading}
        errorState={
          isError && !movements
            ? { title: "No pudimos cargar los movimientos", onRetry: refetch, isRetrying: isFetching }
            : undefined
        }
        getRowId={(row) => row.id}
        emptyMessage={
          isSingleDay
            ? "No hay movimientos registrados para esta fecha."
            : hasRange
              ? "No hay movimientos registrados en el rango seleccionado."
              : "No hay movimientos en los últimos 30 días."
        }
        scrollAreaLabel="Movimientos de inventario"
      />
    </section>
  );
}
