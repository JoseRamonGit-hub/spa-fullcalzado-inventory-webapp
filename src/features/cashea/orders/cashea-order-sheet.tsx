import { useRef } from "react";
import { TriangleAlert, Undo2, X } from "lucide-react";
import { ActivityTimeline } from "@/components/ui/activity-timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { CasheaOrder, CasheaOrderDetail } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD, formatDateTime } from "@/utils/formatters";
import { formatCasheaAgeDays, getCasheaOrderAgeDays, isCasheaOrderLate } from "../data/cashea-filters";
import { getCasheaOrderActions, type CasheaOrderActions } from "../shared/cashea-order-actions";
import {
  formatSignedDiscrepancyUsd,
  getCasheaOrderHistoryEvents,
  getCasheaOrderPlanUsd,
  getCasheaSaleTimestamp,
} from "../data/cashea-receivables";
import { CasheaLogoIcon } from "../shared/cashea-logo-icon";
import { CasheaOrderAmountList } from "../shared/cashea-order-amount-list";
import {
  CasheaCouponBadge,
  CasheaDiscrepancyBadge,
  CasheaInvoiceNumber,
  CasheaOrderNumber,
  CasheaOrderStatusBadge,
} from "../shared/cashea-order-primitives";
import { CasheaOrderProducts } from "../shared/cashea-order-products";

type ActivityLoadState = {
  isError: boolean;
  isFetching: boolean;
  onRetry: () => void;
};

type CasheaOrderSheetProps = {
  order: CasheaOrderDetail | null;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void | Promise<void>;
  actions?: CasheaOrderActions;
  activityState?: ActivityLoadState;
  unavailable?: { message: string; onRetry?: () => void; isRetrying: boolean };
};

const DESTRUCTIVE_ACTION_CLASS_NAME = "text-destructive hover:bg-destructive/10 hover:text-destructive";
const SECTION_HEADING_CLASS_NAME =
  "bg-muted operational-label text-muted-foreground flex min-h-8 items-center border-y px-4 @sm:px-6";

export function CasheaOrderSheet({
  order,
  isOpen,
  onOpenChange,
  actions,
  activityState,
  unavailable,
}: CasheaOrderSheetProps) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const saleTimestamp = order && getCasheaSaleTimestamp(order);

  const closeThen =
    <T,>(action: (order: T) => void) =>
    async (target: T) => {
      returnFocus.current = null;
      await onOpenChange(false);
      action(target);
    };
  const sheetActions: CasheaOrderActions | undefined = actions && {
    onCollectOrder: closeThen(actions.onCollectOrder),
    onAdjustOrder: closeThen(actions.onAdjustOrder),
    onReturnOrder: closeThen(actions.onReturnOrder),
    onVoidOrder: closeThen(actions.onVoidOrder),
    onRevertDeposit: closeThen(actions.onRevertDeposit),
  };

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className="@container w-full gap-0 motion-reduce:animate-none max-sm:border-l-0 sm:max-w-[32rem]"
        onOpenAutoFocus={() => {
          returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus.current?.focus({ preventScroll: true });
          returnFocus.current = null;
        }}
      >
        <SheetHeader className="flex-row items-start gap-3 border-b px-4 py-4 @sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <SheetTitle className="font-heading flex min-w-0 items-center gap-2 text-base leading-tight font-bold tracking-tight @sm:text-lg">
                <CasheaLogoIcon className="size-5" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {order ? (
                    <>
                      Orden <span className="sr-only">Cashea </span>
                      <CasheaOrderNumber value={order.order_number} deposit={order.deposit} />
                    </>
                  ) : (
                    "Orden Cashea"
                  )}
                </span>
              </SheetTitle>
              {order && <CasheaOrderStatusBadge status={order.status} />}
              {order?.has_pending_discrepancy && (
                <CasheaDiscrepancyBadge
                  saleTotalUsd={order.sale_total_usd}
                  orderTotalUsd={order.total_usd}
                  discrepancyUsd={order.discrepancy_usd}
                  label="Discrepancia pendiente"
                />
              )}
            </div>
            <SheetDescription className="mt-1 text-xs [overflow-wrap:anywhere]">
              {order ? (
                <>
                  <CasheaInvoiceNumber value={order.invoice_number} withLabel />
                  <time dateTime={saleTimestamp ?? order.sale_date} className="block @sm:inline">
                    <span aria-hidden="true" className="hidden @sm:inline">
                      {" · "}
                    </span>
                    {saleTimestamp ? formatDateTime(saleTimestamp) : formatCalendarDateString(order.sale_date)}
                  </time>
                  {order.coupon_usd > 0 && (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        Total en Cashea con descuento:{" "}
                        <span className="text-foreground font-semibold tabular-nums">
                          {formatCurrencyUSD(getCasheaOrderPlanUsd(order))}
                        </span>
                      </span>
                      <CasheaCouponBadge amount={order.coupon_usd} />
                    </span>
                  )}
                </>
              ) : (
                <span role="status">{unavailable?.message}</span>
              )}
            </SheetDescription>
          </div>
          <SheetClose asChild>
            <Button
              variant="ghost"
              size="icon-lg"
              className="text-muted-foreground -my-1 -me-2 size-11"
              aria-label="Cerrar"
            >
              <X aria-hidden="true" />
            </Button>
          </SheetClose>
        </SheetHeader>
        {order && (
          <CasheaOrderSheetBody order={order} isOpen={isOpen} actions={sheetActions} activityState={activityState} />
        )}
        {!order && unavailable?.onRetry && (
          <Button
            variant="outline"
            className="mx-4 mt-4 self-start @sm:mx-6"
            onClick={unavailable.onRetry}
            disabled={unavailable.isRetrying}
          >
            Reintentar
          </Button>
        )}
      </SheetContent>
    </Sheet>
  );
}

function CasheaOrderSheetBody({
  order,
  isOpen,
  actions,
  activityState,
}: {
  order: CasheaOrderDetail;
  isOpen: boolean;
  actions?: CasheaOrderActions;
  activityState?: ActivityLoadState;
}) {
  const hasDiscrepancy =
    Boolean(order.has_pending_discrepancy) && order.sale_total_usd != null && order.discrepancy_usd != null;

  return (
    <>
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {hasDiscrepancy && order.sale_total_usd != null && order.discrepancy_usd != null && (
          <section
            aria-label="Discrepancia entre documentos"
            className="border-warning/35 bg-warning/10 border-b px-4 py-3 text-xs @sm:px-6"
          >
            <div className="text-warning-foreground dark:text-warning flex items-start gap-2 font-semibold">
              <TriangleAlert className="text-warning mt-px size-4 shrink-0" aria-hidden="true" />
              <span>Discrepancia pendiente de revisión</span>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-2">
              <div className="bg-card/80 rounded-sm border px-2.5 py-1.5">
                <dt className="text-muted-foreground text-[11px]">Venta registrada</dt>
                <dd className="data-value mt-0.5 text-sm font-semibold">{formatCurrencyUSD(order.sale_total_usd)}</dd>
              </div>
              <div className="bg-card/80 rounded-sm border px-2.5 py-1.5">
                <dt className="text-muted-foreground text-[11px]">Orden Cashea</dt>
                <dd className="data-value mt-0.5 text-sm font-semibold">{formatCurrencyUSD(order.total_usd)}</dd>
              </div>
              <div className="bg-card/80 rounded-sm border px-2.5 py-1.5">
                <dt className="text-muted-foreground text-[11px]">Diferencia</dt>
                <dd className="data-value text-warning-foreground dark:text-warning mt-0.5 text-sm font-semibold">
                  {formatSignedDiscrepancyUsd(order.discrepancy_usd)}
                </dd>
              </div>
            </dl>
            <p className="text-muted-foreground mt-2 leading-snug">
              Ambos importes se conservan sin modificar el Total facturado hasta su revisión administrativa.
            </p>
          </section>
        )}
        <section>
          <h3 className={cn(SECTION_HEADING_CLASS_NAME, "justify-between border-t-0")}>
            Importes <span>USD</span>
          </h3>
          <CasheaOrderAmountList
            order={order}
            variant="sheet"
            footer={
              <div className="border-t-foreground/40 -mt-px flex min-h-10 items-center justify-between gap-3 border-y px-4 @sm:px-6">
                <dt className="text-xs font-semibold">Neto esperado</dt>
                <dd className="data-value text-end text-base font-semibold">
                  {formatCurrencyUSD(order.expected_net_usd)}
                </dd>
              </div>
            }
          />
        </section>
        <div className="mt-4">
          {order.sale_id ? (
            <CasheaOrderProducts saleId={order.sale_id} isOpen={isOpen} />
          ) : (
            <p className="text-muted-foreground px-4 text-sm @sm:px-6">
              Esta inicial se registró junto con otras. El sistema no tiene un desglose individual de productos para
              esta orden.
            </p>
          )}
        </div>
        <div className="px-4 @sm:px-6">
          <CasheaOrderHistory order={order} activityState={activityState} />
        </div>
      </div>

      {actions && <CasheaOrderSheetFooter order={order} actions={actions} />}
    </>
  );
}

function CasheaOrderHistory({ order, activityState }: { order: CasheaOrderDetail; activityState?: ActivityLoadState }) {
  const events = getCasheaOrderHistoryEvents(order).map(({ date, actor, ...event }) => ({
    ...event,
    metadata: (
      <>
        <time dateTime={date}>{formatDateTime(date)}</time>
        {actor && <> · {actor}</>}
      </>
    ),
  }));

  if (order.status === "pending") {
    const ageDays = getCasheaOrderAgeDays(order.sale_date);
    const age = formatCasheaAgeDays(ageDays);
    events.unshift({
      id: "pending",
      label: "Esperando Depósito Cashea",
      metadata: isCasheaOrderLate(order, ageDays) ? <Badge variant="warning">{age}</Badge> : <span>{age}</span>,
    });
  }

  return (
    <>
      <ActivityTimeline title="Actividad de la orden" events={events} />
      {!order.activity && (
        <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <p role={activityState?.isError ? "alert" : "status"}>
            {activityState?.isError ? "No pudimos cargar el historial completo de la orden." : "Cargando actividad…"}
          </p>
          {activityState?.isError && (
            <Button variant="outline" size="xs" disabled={activityState.isFetching} onClick={activityState.onRetry}>
              Reintentar
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function CasheaOrderSheetFooter({ order, actions }: { order: CasheaOrder; actions: CasheaOrderActions }) {
  const available = getCasheaOrderActions(order);
  if (!available) return null;
  const { canRevertDeposit, individualOrder } = available;

  return (
    <SheetFooter
      className={cn(
        "shrink-0 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] @sm:px-6",
        individualOrder && "grid grid-cols-2 @min-[31rem]:grid-cols-[1fr_auto_auto_auto] [&>button]:px-3",
      )}
    >
      {individualOrder && (
        <>
          <Button
            variant="outline"
            className={cn("@min-[31rem]:justify-self-start", DESTRUCTIVE_ACTION_CLASS_NAME)}
            onClick={() => actions.onVoidOrder(individualOrder)}
          >
            Anular
          </Button>
          <Button variant="outline" onClick={() => actions.onAdjustOrder(individualOrder)}>
            Ajustar
          </Button>
          <Button
            variant="outline"
            className="@max-[23rem]:col-span-full"
            onClick={() => actions.onReturnOrder(individualOrder)}
          >
            Devolución / Cambio
          </Button>
        </>
      )}
      {canRevertDeposit ? (
        <Button
          variant="outline"
          className={cn("self-start", DESTRUCTIVE_ACTION_CLASS_NAME)}
          onClick={() => actions.onRevertDeposit(order)}
        >
          <Undo2 data-icon="inline-start" aria-hidden="true" />
          Revertir depósito
        </Button>
      ) : (
        <Button className="@max-[23rem]:col-span-full" onClick={() => actions.onCollectOrder(order)}>
          Cobrar orden
        </Button>
      )}
    </SheetFooter>
  );
}
