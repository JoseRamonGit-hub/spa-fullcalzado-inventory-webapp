import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { useAuthStore } from "@/features/auth";
import { useCasheaCollectionStatus } from "@/features/cashea";
import { Route } from "@/routes/_app/cash-closes";
import type { CalendarDateRange } from "@/types";
import { formatDate, formatDateForBackend, getSingleCalendarDate } from "@/utils/formatters";
import {
  buildCashCloseHistory,
  getCashCloseDayState,
  getCashCloseFigures,
  getSummaryFigures,
  type CashCloseHistoryRow,
} from "./cash-close-ledger";
import { columns } from "./columns";
import { CashCloseModal } from "./components/cash-close-modal";
import { CashCloseSheet } from "./components/cash-close-sheet";
import { DayClosePanel, DayClosePanelSkeleton, type DayCloseState } from "./components/day-close-panel";
import { Topbar } from "./components/topbar";
import { useGenerateCashClose } from "./hooks/use-cash-close-mutations";
import { useCashCloses, useCashCloseSummary, useUnclosedCashCloseDays } from "./hooks/use-cash-close-queries";

const OPEN_ROW_CLASS_NAME = "bg-primary/8 hover:bg-primary/10 shadow-[inset_2px_0_0_var(--color-primary)]";
const UNCLOSED_ROW_CLASS_NAME = "bg-warning/10 hover:bg-warning/15 shadow-[inset_2px_0_0_var(--color-warning)]";

export function CashClosesPage() {
  const { from, to, cashCloseId } = Route.useSearch();
  const navigate = useNavigate({ from: "/cash-closes" });
  const user = useAuthStore((s) => s.user);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const range: CalendarDateRange = { from, to };
  const hasRange = Boolean(from || to);
  const singleDate = getSingleCalendarDate(range);
  const hasMultiDayRange = hasRange && !singleDate;

  const setDetailSheetOpen = (isOpen: boolean) => {
    if (!isOpen && cashCloseId) {
      void navigate({
        replace: true,
        resetScroll: false,
        search: (prev) => ({ ...prev, cashCloseId: undefined }),
      });
    }
  };

  const openDetailSheet = (row: CashCloseHistoryRow) => {
    void navigate({
      resetScroll: false,
      search: (prev) => ({ ...prev, cashCloseId: row.id }),
    });
  };

  const todayKey = formatDateForBackend(new Date());
  const { data: cashCloses, isLoading, isError, isFetching, refetch } = useCashCloses(range);
  const todayCashClosesQuery = useCashCloses({ from: todayKey, to: todayKey }, { enabled: hasMultiDayRange });
  const summaryQuery = useCashCloseSummary(singleDate);
  const unclosedQuery = useUnclosedCashCloseDays();
  const casheaStatusQuery = useCasheaCollectionStatus(range);
  const casheaStatuses = casheaStatusQuery.data;
  const closeMutation = useGenerateCashClose();

  const setRange = (nextRange: CalendarDateRange) => {
    navigate({ search: (prev) => ({ ...prev, from: nextRange.from, to: nextRange.to }) });
  };

  const viewedDate = singleDate ?? todayKey;
  const isToday = viewedDate === todayKey;
  const viewedDateLabel = formatDate(`${viewedDate}T12:00:00`);
  const panelTitle = isToday ? `Hoy · ${viewedDateLabel}` : viewedDateLabel;

  const unclosedDays = unclosedQuery.data ?? [];
  const filteredUnclosedDays = hasRange
    ? unclosedDays.filter((day) => (!from || day.date >= from) && (!to || day.date <= to))
    : unclosedDays;
  const rows = buildCashCloseHistory({
    cashCloses: cashCloses ?? [],
    unclosedDays: filteredUnclosedDays,
    casheaStatuses: casheaStatuses ?? [],
  });
  const detailRow = rows.find((row) => row.id === cashCloseId) ?? null;

  const panelCashCloses = hasMultiDayRange ? todayCashClosesQuery.data : cashCloses;
  const isPanelCloseLoading = hasMultiDayRange ? todayCashClosesQuery.isLoading : isLoading;
  const isPanelCloseError = hasMultiDayRange ? todayCashClosesQuery.isError : isError;
  const isPanelCloseFetching = hasMultiDayRange ? todayCashClosesQuery.isFetching : isFetching;
  const refetchPanelClose = hasMultiDayRange ? todayCashClosesQuery.refetch : refetch;

  const figures = summaryQuery.data ? getSummaryFigures(summaryQuery.data) : null;
  const dayState: DayCloseState | null =
    isPanelCloseError || summaryQuery.isError
      ? {
          kind: "unverified",
          reason: isPanelCloseError ? "close" : "summary",
          isRetrying: (isPanelCloseError && isPanelCloseFetching) || (summaryQuery.isError && summaryQuery.isFetching),
          retry: () => {
            if (isPanelCloseError) refetchPanelClose();
            if (summaryQuery.isError) summaryQuery.refetch();
          },
        }
      : figures && panelCashCloses
        ? getCashCloseDayState({
            viewedDate,
            todayKey,
            figures,
            cashClose: panelCashCloses.find((cashClose) => cashClose.date === viewedDate),
            lastClose: hasRange ? undefined : cashCloses?.find((cashClose) => cashClose.date < todayKey),
            unclosedDates: singleDate ? [] : unclosedDays.map((day) => day.date),
          })
        : null;
  const update = dayState?.kind === "outdated" ? dayState : undefined;
  const canSave = Boolean(user && (dayState?.kind === "open" || dayState?.kind === "outdated"));

  if (confirmOpen && !canSave && !closeMutation.isPending) {
    setConfirmOpen(false);
  }

  const handleConfirmClose = () => {
    if (!canSave || closeMutation.isPending) return;

    const promise = closeMutation.mutateAsync(undefined, { onSuccess: () => setConfirmOpen(false) });
    toast.promise(promise, {
      loading: update ? "Actualizando el cierre…" : "Cerrando el día…",
      success: update ? "Cierre actualizado" : "Día cerrado",
      error: update ? "No se pudo actualizar el cierre" : "No se pudo cerrar el día",
    });
  };

  const isHistoryLoading = isLoading || unclosedQuery.isLoading;
  const isHistoryFetching = isFetching || unclosedQuery.isFetching;
  const hasHistoryError = (isError && !cashCloses) || (unclosedQuery.isError && !unclosedQuery.data);
  const retryHistory = () => {
    if (isError) refetch();
    if (unclosedQuery.isError) unclosedQuery.refetch();
  };

  function renderDayPanel() {
    if (summaryQuery.isLoading || isPanelCloseLoading || (!panelCashCloses && !isPanelCloseError)) {
      return <DayClosePanelSkeleton />;
    }

    if (!figures || !dayState) {
      if (!summaryQuery.isError) return null;
      return (
        <div className="border-b px-3 py-3 md:px-4">
          <div
            role="alert"
            className="border-warning/30 bg-warning/10 text-warning-foreground flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
          >
            {isToday ? "No se pudo cargar el cuadre de hoy." : "No se pudo cargar el cuadre de la fecha filtrada."}
            <Button
              variant="outline"
              size="sm"
              onClick={() => summaryQuery.refetch()}
              disabled={summaryQuery.isFetching}
              className="shrink-0"
            >
              <RefreshCw data-icon="inline-start" aria-hidden="true" />
              {summaryQuery.isFetching ? "Reintentando…" : "Reintentar"}
            </Button>
          </div>
        </div>
      );
    }

    const panelFigures = !isToday && dayState.kind === "closed" ? getCashCloseFigures(dayState.cashClose) : figures;
    const panelClosedAt =
      !isToday && dayState.kind === "closed" ? (dayState.cashClose.closed_at ?? undefined) : undefined;

    return (
      <DayClosePanel
        key={viewedDate}
        date={viewedDate}
        closedAt={panelClosedAt}
        title={panelTitle}
        figures={panelFigures}
        state={dayState}
        onRequestClose={() => setConfirmOpen(true)}
        isPending={closeMutation.isPending}
        canClose={canSave}
      />
    );
  }

  return (
    <main className="custom-scrollbar @container/cash-close flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <Topbar from={from} to={to} onRangeChange={setRange} />
      {renderDayPanel()}

      <div className="flex min-w-0 shrink-0 flex-col md:min-h-64 md:flex-1">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 pt-5 pb-2 md:px-4 md:pt-7">
          <h2 className="text-sm font-semibold">Historial de cierres</h2>
          {casheaStatusQuery.isError && (
            <div role="status" className="text-muted-foreground flex items-center gap-2 text-xs">
              <span>No pudimos cargar el cobro Cashea.</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={casheaStatusQuery.isFetching}
                onClick={() => void casheaStatusQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          )}
        </div>
        <DataTable
          tableClassName="[&_td]:px-2 [&_th]:px-2 [&_:is(th,td):nth-child(5)]:ps-6 [&_:is(th,td):first-child]:ps-3 md:[&_:is(th,td):first-child]:ps-4 md:[&_:is(th,td):last-child]:ps-4 [&_th_button]:leading-tight [&_th_button]:whitespace-nowrap [&_th_svg]:shrink-0"
          columns={columns}
          paginationNoun="cierres"
          data={rows}
          isLoading={isHistoryLoading}
          errorState={
            hasHistoryError
              ? {
                  title: "No pudimos cargar los cierres de caja",
                  onRetry: retryHistory,
                  isRetrying: isHistoryFetching,
                }
              : undefined
          }
          getRowId={(row) => row.id}
          emptyMessage={
            singleDate
              ? "Este día no tiene cierre de caja."
              : hasRange
                ? "No hay cierres de caja en el rango seleccionado."
                : "Todavía no hay cierres de caja."
          }
          onRowClick={openDetailSheet}
          getRowClassName={(row) => {
            if (cashCloseId === row.id) return OPEN_ROW_CLASS_NAME;
            return row.original.kind === "unclosed" ? UNCLOSED_ROW_CLASS_NAME : undefined;
          }}
          getRowAriaLabel={(row) =>
            row.kind === "closed"
              ? `Ver el cierre del ${formatDate(`${row.date}T12:00:00`)}`
              : `Ver el ${formatDate(`${row.date}T12:00:00`)}, día sin cierre`
          }
          scrollAreaLabel="Tabla del historial de cierres"
        />
      </div>

      {figures && (
        <CashCloseModal
          open={confirmOpen && (canSave || closeMutation.isPending)}
          onOpenChange={setConfirmOpen}
          isPending={closeMutation.isPending}
          onConfirm={handleConfirmClose}
          dateLabel={viewedDateLabel}
          figures={figures}
          update={update}
        />
      )}

      <CashCloseSheet
        row={detailRow}
        isOpen={Boolean(cashCloseId)}
        onOpenChange={setDetailSheetOpen}
        unavailable={
          cashCloseId && !detailRow
            ? {
                message: isHistoryLoading
                  ? "Cargando detalle…"
                  : hasHistoryError
                    ? "No pudimos cargar el detalle."
                    : "No encontramos este detalle en el historial.",
                onRetry: hasHistoryError ? retryHistory : undefined,
                isRetrying: isHistoryFetching,
              }
            : undefined
        }
      />
    </main>
  );
}
