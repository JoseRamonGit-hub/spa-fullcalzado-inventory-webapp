import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import { DataTable } from "@/components/ui/data-table";
import type { CasheaOrder } from "@/types";
import { getCasheaColumns, type CasheaTableMeta } from "./columns";
import { Topbar } from "./components/topbar";
import { CasheaPendingSummary } from "./components/cashea-pending-summary";
import { CasheaListFooter } from "./components/cashea-list-footer";
import { CasheaOrderSheet, type CasheaOrderActions } from "./components/cashea-order-sheet";
import { AdjustCasheaOrderDialog } from "./components/adjust-cashea-order-dialog";
import { VoidCasheaOrderDialog } from "./components/void-cashea-order-dialog";
import { RegisterCasheaDepositDialog } from "./components/register-cashea-deposit-dialog";
import { RevertCasheaDepositDialog } from "./components/revert-cashea-deposit-dialog";
import { useCasheaPageModel } from "./hooks/useCasheaPageModel";

export function CasheaPage() {
  const model = useCasheaPageModel();
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");

  const adjustDialog = useDialogTarget<CasheaOrder>();
  const voidDialog = useDialogTarget<CasheaOrder>();
  const depositDialog = useDialogTarget<CasheaOrder[]>();
  const revertDialog = useDialogTarget<string>();

  const orderActions: CasheaOrderActions = {
    onCollectOrder: (order) => depositDialog.open([order]),
    onAdjustOrder: adjustDialog.open,
    onVoidOrder: voidDialog.open,
    onRevertDeposit: (order) => order.deposit_id && revertDialog.open(order.deposit_id),
  };

  const tableMeta: CasheaTableMeta = {
    selectedOrderIds: model.selectedOrderIds,
    onSelectOrders: model.selectOrders,
    ...orderActions,
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Topbar
        onlyOrder={model.onlyOrder}
        onClearFilters={model.clearFilters}
        search={model.searchInput}
        onSearchChange={model.setSearchInput}
        status={model.status}
        statusCounts={model.statusCounts}
        from={model.from}
        to={model.to}
        onStatusChange={model.setStatus}
        onRangeChange={model.setRange}
      />
      <CasheaPendingSummary
        totalSalesUsd={model.totalSalesUsd}
        summary={model.pendingSummary}
        isPending={model.isPendingSummaryLoading || model.tableQuery.isPending}
        isError={model.isPendingSummaryError}
      />
      <DataTable
        columns={getCasheaColumns({ isAdmin })}
        data={model.visibleOrders}
        initialSorting={[{ id: "created_at", desc: true }]}
        isLoading={model.tableQuery.isLoading}
        errorState={
          model.tableError
            ? {
                title: model.onlyOrder
                  ? "No pudimos cargar la orden Cashea"
                  : "No pudimos cargar las cuentas por cobrar Cashea",
                onRetry: model.tableQuery.refetch,
                isRetrying: model.tableQuery.isFetching,
              }
            : undefined
        }
        getRowId={(row) => row.id}
        meta={tableMeta}
        emptyMessage={model.emptyMessage}
        onRowClick={model.openOrderSheet}
        getRowAriaLabel={(row) => `Ver detalle de la orden Cashea ${row.order_number}`}
        getRowClassName={(row) => (model.selectedOrderIds.has(row.id) ? "bg-primary/5 hover:bg-primary/8" : undefined)}
        scrollAreaLabel="Cuentas por cobrar Cashea"
      />
      {!model.tableError && (
        <CasheaListFooter
          orders={model.visibleOrders}
          selectedOrders={isAdmin ? model.selectedOrders : []}
          isLoading={model.tableQuery.isLoading}
          onClearSelection={model.clearSelection}
          onRegisterDeposit={() => depositDialog.open(model.selectedOrders)}
        />
      )}
      <CasheaOrderSheet
        order={model.sheetOrder}
        isOpen={model.isOrderSheetOpen}
        onOpenChange={model.setOrderSheetOpen}
        actions={isAdmin ? orderActions : undefined}
        activityState={{
          isError: model.orderQuery.isError,
          isFetching: model.orderQuery.isFetching,
          onRetry: () => void model.orderQuery.refetch(),
        }}
        unavailable={
          model.searchOrderId && !model.sheetOrder
            ? {
                message: model.orderQuery.isPending
                  ? "Cargando orden…"
                  : model.orderQuery.isError
                    ? "No pudimos cargar la orden."
                    : "No encontramos la orden en el negocio activo.",
                onRetry: model.orderQuery.isError ? () => void model.orderQuery.refetch() : undefined,
                isRetrying: model.orderQuery.isFetching,
              }
            : undefined
        }
      />
      {adjustDialog.target && (
        <AdjustCasheaOrderDialog
          key={adjustDialog.key}
          isOpen={adjustDialog.isOpen}
          onOpenChange={adjustDialog.setIsOpen}
          order={adjustDialog.target}
        />
      )}
      {voidDialog.target && (
        <VoidCasheaOrderDialog
          key={voidDialog.key}
          isOpen={voidDialog.isOpen}
          onOpenChange={voidDialog.setIsOpen}
          order={voidDialog.target}
          onVoided={(orderId) => model.deselectOrderIds([orderId])}
        />
      )}
      {depositDialog.target && (
        <RegisterCasheaDepositDialog
          key={depositDialog.key}
          isOpen={depositDialog.isOpen}
          onOpenChange={depositDialog.setIsOpen}
          orders={depositDialog.target}
          onRegistered={(orderIds) => model.deselectOrderIds(orderIds)}
        />
      )}
      {revertDialog.target && (
        <RevertCasheaDepositDialog
          key={revertDialog.key}
          isOpen={revertDialog.isOpen}
          onOpenChange={revertDialog.setIsOpen}
          depositId={revertDialog.target}
        />
      )}
    </section>
  );
}
