import { useRef } from "react";
import { Ban, Check, IterationCcw, Pencil, Undo2, X } from "lucide-react";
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
import { formatCasheaAgeDays, getCasheaOrderAgeDays, isCasheaOrderLate } from "../cashea-filters";
import { getCasheaOrderHistoryEvents, getCasheaOrderPlanUsd, getCasheaSaleTimestamp } from "../cashea-receivables";
import { CasheaLogoIcon } from "./cashea-logo-icon";
import { CasheaOrderAmountList } from "./cashea-order-amount-list";
import {
  CasheaCouponBadge,
  CasheaInvoiceNumber,
  CasheaOrderNumber,
  CasheaOrderStatusBadge,
} from "./cashea-order-primitives";
import { CasheaOrderProducts } from "./cashea-order-products";

export type CasheaOrderActions = {
  onCollectOrder: (order: CasheaOrder) => void;
  onAdjustOrder: (order: CasheaOrder) => void;
  onReturnOrder: (order: CasheaOrder) => void;
  onVoidOrder: (order: CasheaOrder) => void;
  onRevertDeposit: (order: CasheaOrder) => void;
};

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

const DESTRUCTIVE_GHOST_CLASS_NAME = "text-destructive hover:bg-destructive/10 hover:text-destructive";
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

  const closeThen = (action: (order: CasheaOrder) => void) => async (target: CasheaOrder) => {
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
  return (
    <>
      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1.5rem,env(safe-area-inset-bottom))]">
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
  const events = getCasheaOrderHistoryEvents(order).map(({ date, ...event }) => ({
    ...event,
    metadata: <time dateTime={date}>{formatDateTime(date)}</time>,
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
  if (order.status === "voided") return null;

  return (
    <SheetFooter className="shrink-0 gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] @sm:px-6">
      {order.status === "collected" ? (
        <Button
          variant="ghost"
          className={cn("self-end", DESTRUCTIVE_GHOST_CLASS_NAME)}
          onClick={() => actions.onRevertDeposit(order)}
        >
          <Undo2 data-icon="inline-start" aria-hidden="true" />
          Revertir depósito
        </Button>
      ) : !order.sale_id ? (
        <Button onClick={() => actions.onCollectOrder(order)}>Cobrar orden</Button>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 @min-[27rem]:grid-cols-2">
            <Button variant="outline" onClick={() => actions.onReturnOrder(order)}>
              <IterationCcw data-icon="inline-start" aria-hidden="true" />
              Devolución / Cambio
            </Button>
            <Button onClick={() => actions.onCollectOrder(order)}>
              <Check data-icon="inline-start" aria-hidden="true" />
              Cobrar orden
            </Button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              className={cn("-ms-2.5", DESTRUCTIVE_GHOST_CLASS_NAME)}
              onClick={() => actions.onVoidOrder(order)}
            >
              <Ban data-icon="inline-start" aria-hidden="true" />
              Anular
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground -me-2.5"
              onClick={() => actions.onAdjustOrder(order)}
            >
              <Pencil data-icon="inline-start" aria-hidden="true" />
              Ajustar
            </Button>
          </div>
        </div>
      )}
    </SheetFooter>
  );
}
