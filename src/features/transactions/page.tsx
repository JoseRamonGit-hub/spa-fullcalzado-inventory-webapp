import { useSalesSummary, useTransactions } from "./hooks/useTransactionQueries";
import { Topbar } from "./components/topbar";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { columns, saleRowClassName } from "./columns";
import { SalesSummary } from "./components/sales-summary";
import { Route } from "@/routes/_app/transactions";
import { Link, useNavigate } from "@tanstack/react-router";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { AttachCasheaOrderDialog } from "@/features/cashea/components/attach-cashea-order-dialog";
import type { CalendarDateRange } from "@/types";
import { formatDateForBackend, getSingleCalendarDate } from "@/utils/formatters";
import type { TransactionsTableMeta } from "./columns";
import { canAttachCasheaOrder, groupSaleRows } from "./sales-display";

export function TransactionsPage() {
  const { from, to, saleId } = Route.useSearch();
  const navigate = useNavigate({ from: "/transactions" });
  const range: CalendarDateRange = { from, to };
  const hasRange = Boolean(from || to);
  const isSingleDay = Boolean(getSingleCalendarDate(range));
  const today = formatDateForBackend(new Date());

  const setRange = (nextRange: CalendarDateRange) => {
    const isDefaultToday = nextRange.from === today && nextRange.to === today;
    navigate({
      search: (prev) => ({
        ...prev,
        saleId: undefined,
        from: isDefaultToday ? undefined : nextRange.from,
        to: isDefaultToday ? undefined : nextRange.to,
      }),
    });
  };

  const {
    data: transactions,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useTransactions(saleId ? { ...range, saleId } : range);
  const summaryQuery = useSalesSummary(range, { enabled: !saleId });
  const saleRows = groupSaleRows(transactions ?? []);
  const selectedRow = saleId ? saleRows.find((row) => row.sale_id === saleId) : undefined;

  const isAdmin = useAuthStore((state) => state.user?.role === "admin");
  const attachDialog = useDialogTarget<string>();
  const attachSaleLines = (transactions ?? []).filter((transaction) => transaction.sale_id === attachDialog.target);

  const tableMeta: TransactionsTableMeta = {
    canAttachCasheaOrder: (transaction) => canAttachCasheaOrder(transaction, { isAdmin, today }),
    onAttachCasheaOrder: attachDialog.open,
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Topbar from={from} to={to} onRangeChange={setRange} />
      {saleId ? (
        <div className="border-b px-3 py-2 md:px-4">
          <Button asChild size="sm" variant="outline">
            <Link to="/transactions" search={range}>
              Ver todas las ventas del período
            </Link>
          </Button>
        </div>
      ) : (
        <SalesSummary
          summary={summaryQuery.data}
          isPending={summaryQuery.isPending}
          isError={summaryQuery.isError && !summaryQuery.data}
        />
      )}
      <DataTable
        columns={columns}
        paginationNoun="ventas"
        initialSorting={[{ id: "created_at", desc: true }]}
        data={saleRows}
        getSubRows={(row) => row.lines}
        getRowClassName={saleRowClassName}
        isLoading={isLoading}
        errorState={
          isError && !transactions
            ? { title: "No pudimos cargar las ventas", onRetry: refetch, isRetrying: isFetching }
            : undefined
        }
        getRowId={(row) => row.id}
        autoExpandRowId={selectedRow?.lines ? selectedRow.id : undefined}
        meta={tableMeta}
        emptyMessage={
          saleId
            ? "No se encontró la venta en el negocio activo."
            : isSingleDay
              ? "No hay ventas registradas para esta fecha."
              : hasRange
                ? "No hay ventas registradas en el rango seleccionado."
                : "No hay ventas registradas hoy."
        }
        scrollAreaLabel="Ventas"
      />
      {attachDialog.target && (
        <AttachCasheaOrderDialog
          key={attachDialog.key}
          isOpen={attachDialog.isOpen}
          onOpenChange={attachDialog.setIsOpen}
          saleId={attachDialog.target}
          saleLines={attachSaleLines}
        />
      )}
    </section>
  );
}
