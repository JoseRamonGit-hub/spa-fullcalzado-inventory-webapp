import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCan } from "@/features/auth/permissions";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { useDialogTarget } from "@/hooks/use-dialog-target";
import { DataTable } from "@/components/ui/data-table";
import type { CasheaOrder } from "@/types";
import { casheaRowClassName, getCasheaColumns, type CasheaTableMeta } from "./columns";
import { Topbar } from "./components/topbar";
import { CasheaPendingSummary } from "./components/cashea-pending-summary";
import { CasheaListFooter } from "./components/cashea-list-footer";
import type { CasheaOrderActions, PendingIndividualOrder } from "./cashea-order-actions";
import { CasheaOrderSheet } from "./components/cashea-order-sheet";
import { AdjustCasheaOrderDialog } from "./components/adjust-cashea-order-dialog";
import { CasheaReturnDialog } from "./components/cashea-return-dialog";
import { VoidCasheaOrderDialog } from "./components/void-cashea-order-dialog";
import { RegisterCasheaDepositDialog } from "./components/register-cashea-deposit-dialog";
import { RevertCasheaDepositDialog } from "./components/revert-cashea-deposit-dialog";
import { useCasheaPageModel } from "./hooks/useCasheaPageModel";
import type { CasheaReturnOrderStatus } from "./cashea-return-draft";

export function CasheaPage() {
  const model = useCasheaPageModel();
  const canManageCashea = useCan("cashea.manage");
  const activeBusinessId = useBusinessStore((state) => state.activeBusinessId);

  const adjustDialog = useDialogTarget<PendingIndividualOrder>();
  const returnDialog = useDialogTarget<{
    order: PendingIndividualOrder;
    initialOrderStatus?: CasheaReturnOrderStatus;
  }>();
  const voidDialog = useDialogTarget<PendingIndividualOrder>();
  const depositDialog = useDialogTarget<CasheaOrder[]>();
  const revertDialog = useDialogTarget<string>();
  const [cashCloseReminderBusinessId, setCashCloseReminderBusinessId] = useState<string | null>(null);
  const showCashCloseReminder = Boolean(activeBusinessId && cashCloseReminderBusinessId === activeBusinessId);

  const orderActions: CasheaOrderActions = {
    onCollectOrder: (order) => depositDialog.open([order]),
    onAdjustOrder: adjustDialog.open,
    onReturnOrder: (order) => returnDialog.open({ order }),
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
        canManageCashea={canManageCashea}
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
      {showCashCloseReminder && (
        <div
          role="status"
          aria-label="Recordatorio de Cierre de caja"
          className="border-warning/35 bg-warning/10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-xs md:px-4"
        >
          <p className="text-warning-foreground dark:text-warning flex items-center gap-2 font-medium">
            <TriangleAlert className="text-warning size-4 shrink-0" aria-hidden="true" />
            <span>Ya existe un Cierre de caja guardado para hoy. Actualízalo para reflejar esta operación.</span>
          </p>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="xs">
              <Link to="/cash-closes">Ir a Cierres de caja</Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Cerrar recordatorio"
              onClick={() => setCashCloseReminderBusinessId(null)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      <DataTable
        columns={getCasheaColumns({ canManageCashea })}
        paginationNoun="órdenes"
        data={model.visibleOrders}
        initialSorting={[{ id: "sale_date", desc: true }]}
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
        getRowClassName={casheaRowClassName}
        scrollAreaLabel="Cuentas por cobrar Cashea"
        footer={
          canManageCashea ? (
            <CasheaListFooter
              selectedOrders={model.selectedOrders}
              onClearSelection={model.clearSelection}
              onRegisterDeposit={() => depositDialog.open(model.selectedOrders)}
            />
          ) : undefined
        }
      />
      <CasheaOrderSheet
        order={model.sheetOrder}
        isOpen={model.isOrderSheetOpen}
        onOpenChange={model.setOrderSheetOpen}
        actions={canManageCashea ? orderActions : undefined}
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
      {canManageCashea && adjustDialog.target && (
        <AdjustCasheaOrderDialog
          key={adjustDialog.key}
          isOpen={adjustDialog.isOpen}
          onOpenChange={adjustDialog.setIsOpen}
          order={adjustDialog.target}
        />
      )}
      {canManageCashea && returnDialog.target && (
        <CasheaReturnDialog
          key={`return-${returnDialog.key}`}
          isOpen={returnDialog.isOpen}
          onOpenChange={returnDialog.setIsOpen}
          {...returnDialog.target}
          onCompleted={({ orderId, hasTodayCashClose }) => {
            model.deselectOrderIds([orderId]);
            if (hasTodayCashClose && activeBusinessId) setCashCloseReminderBusinessId(activeBusinessId);
          }}
        />
      )}
      {canManageCashea && voidDialog.target && (
        <VoidCasheaOrderDialog
          key={`void-${voidDialog.key}`}
          isOpen={voidDialog.isOpen}
          onOpenChange={voidDialog.setIsOpen}
          order={voidDialog.target}
          onStartReturn={(order) => returnDialog.open({ order, initialOrderStatus: "canceled" })}
          onVoided={(orderId) => model.deselectOrderIds([orderId])}
        />
      )}
      {canManageCashea && depositDialog.target && (
        <RegisterCasheaDepositDialog
          key={depositDialog.key}
          isOpen={depositDialog.isOpen}
          onOpenChange={depositDialog.setIsOpen}
          orders={depositDialog.target}
          onRegistered={(orderIds) => model.deselectOrderIds(orderIds)}
        />
      )}
      {canManageCashea && revertDialog.target && (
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
