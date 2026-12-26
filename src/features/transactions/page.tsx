import { useSalesSummary, useTransactions } from "./hooks/use-transaction-queries";
import { Topbar } from "./components/topbar";
import { DataTable } from "@/components/ui/data-table";
import { columns, saleRowClassName } from "./columns";
import { SalesSummary } from "./components/sales-summary";
import { Route } from "@/routes/_app/transactions";
import { useNavigate } from "@tanstack/react-router";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import { useModalStore } from "@/components/modals/store/use-modal-store";
import { useCan } from "@/features/auth";
import { AttachCasheaOrderDialog } from "@/features/cashea";
import type { CalendarDateRange } from "@/types";
import { formatDateForBackend, getSingleCalendarDate } from "@/utils/formatters";
import type { TransactionsTableMeta } from "./columns";
import { canAttachCasheaOrder, getSaleReturnOrigin, toSaleTableRows } from "./sales-display";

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
    data: sales,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useTransactions(saleId ? { ...range, saleId } : range);
  const summaryQuery = useSalesSummary(range, { enabled: !saleId });
  const saleRows = toSaleTableRows(sales ?? []);
  const selectedRow = saleId ? saleRows.find((row) => row.sale_id === saleId) : undefined;

  const canOperate = useCan("operations.use");
  const canAttachPast = useCan("cashea.attach_past");
  const openReturnModalWithOrigin = useModalStore((state) => state.openReturnModalWithOrigin);
  const attachDialog = useDialogTarget<string>();
  const attachSale = attachDialog.target
    ? (sales ?? []).find((sale) => sale.sale_id === attachDialog.target)
    : undefined;

  const tableMeta: TransactionsTableMeta = {
    canAttachCasheaOrder: (sale) => canOperate && canAttachCasheaOrder(sale, { canAttachPast, today }),
    onAttachCasheaOrder: attachDialog.open,
    getReturnOrigin: (sale) => (canOperate ? getSaleReturnOrigin(sale) : null),
    onStartReturn: openReturnModalWithOrigin,
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Topbar from={from} to={to} onlySale={Boolean(saleId)} onRangeChange={setRange} />
      {!saleId && (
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
          isError && !sales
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
      {attachSale?.sale_id && (
        <AttachCasheaOrderDialog
          key={attachDialog.key}
          isOpen={attachDialog.isOpen}
          onOpenChange={attachDialog.setIsOpen}
          sale={{
            id: attachSale.sale_id,
            date: attachSale.date,
            totalUsd: attachSale.total_usd,
            lines: attachSale.lines,
          }}
        />
      )}
    </section>
  );
}
