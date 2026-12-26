import type { ReactNode } from "react";
import type { DataTableFeatures } from "@/types/table";
import type { Row } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, IterationCcw, ReceiptText } from "lucide-react";
import type { ReturnItemOriginTransaction, ReturnSubsequentReturnLink, ReturnWithRelations } from "@/types";
import { preloadReturnModal } from "@/components/modals/preload";
import { useModalStore } from "@/components/modals/store/use-modal-store";
import { Button } from "@/components/ui/button";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCan } from "@/features/auth";
import { ReturnMovementBadge } from "@/features/returns/components/return-movement-badge";
import { CasheaLogoIcon, CasheaOrderNumber } from "@/features/cashea";
import { cn } from "@/lib/utils";
import { formatCalendarDateString, formatCurrencyUSD, formatCurrencyVES, formatExchangeRate } from "@/utils/formatters";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { convertUsdToVes } from "@/utils/money";
import {
  deliveryKindLabels,
  getCasheaReturnCredit,
  getOriginDeliveryKind,
  getReturnLinkedOrigins,
  getReturnOutcome,
  getReturnPurchaseTotals,
  hasReturnableExchangeDeliveries,
  returnTypeLabels,
} from "../return-display";
import { SplitReturnOutcome } from "./split-return-outcome";

const RELATED_LINK_CLASS_NAME =
  "text-primary inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline";

function SummaryCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 px-3 py-2">
      <p className="operational-label text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function CurrencyPair({ usd, ves, className }: { usd: number; ves: number; className?: string }) {
  const unitClassName = cn("operational-label", className ? "opacity-70" : "text-muted-foreground");

  return (
    <div className={cn("mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs", className)}>
      <span className="inline-flex items-baseline gap-1.5">
        <span className={unitClassName}>USD</span>
        <span className="data-value font-semibold">{formatCurrencyUSD(usd)}</span>
      </span>
      <span className="inline-flex items-baseline gap-1.5">
        <span className={unitClassName}>Bs.</span>
        <span className="data-value font-semibold">{formatCurrencyVES(ves, { includeCurrency: false })}</span>
      </span>
    </div>
  );
}

function OriginLineProvenance({ origin }: { origin: ReturnItemOriginTransaction }) {
  const deliveryKind = getOriginDeliveryKind(origin);
  const formattedDate = formatCalendarDateString(origin.date);
  const label = `Desde ${deliveryKindLabels[deliveryKind]}${formattedDate ? ` · ${formattedDate}` : ""}`;

  if (deliveryKind === "sale" && origin.sale_id) {
    return (
      <Link
        to="/transactions"
        search={{ from: origin.date, to: origin.date, saleId: origin.sale_id }}
        className="text-primary inline-flex items-center gap-1 text-[11px] font-medium underline-offset-4 hover:underline"
      >
        <span>{label}</span>
        <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
      </Link>
    );
  }

  if (deliveryKind === "exchange" && origin.return_id) {
    return (
      <Link
        to="/returns"
        search={{ from: origin.date, to: origin.date, returnId: origin.return_id }}
        className="text-primary inline-flex items-center gap-1 text-[11px] font-medium underline-offset-4 hover:underline"
      >
        <span>{label}</span>
        <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
      </Link>
    );
  }

  return <span className="text-muted-foreground text-[11px]">{label}</span>;
}

function SubsequentReturnsLineNote({ links }: { links: readonly ReturnSubsequentReturnLink[] }) {
  const uniqueByReturn = new Map<string, ReturnSubsequentReturnLink>();
  for (const link of links) {
    if (!uniqueByReturn.has(link.return_id)) uniqueByReturn.set(link.return_id, link);
  }

  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
      {[...uniqueByReturn.values()].map((link) => (
        <Link
          key={link.return_id}
          to="/returns"
          search={{ from: link.date, to: link.date, returnId: link.return_id }}
          className="text-primary inline-flex items-center gap-1 text-[11px] font-medium underline-offset-4 hover:underline"
        >
          <span>Devuelto en {returnTypeLabels[link.return_type].singular}</span>
          <ArrowUpRight className="size-3 shrink-0" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}

export function ExpandedReturnRow({ row }: { row: Row<DataTableFeatures, ReturnWithRelations> }) {
  const data = row.original;
  const canOperate = useCan("operations.use");
  const openReturnModalWithOrigin = useModalStore((state) => state.openReturnModalWithOrigin);
  const outcome = getReturnOutcome(data);
  const order = data.origin_cashea_order;
  const sale = data.replacement_sale;
  const originSale = data.origin_sale;
  const liveCasheaOrder = !order ? (originSale?.cashea_order ?? null) : null;
  const newCasheaOrder = sale?.cashea_order ?? null;
  const effectiveRate = order?.void_exchange_rate ?? data.exchange_rate;
  const casheaCredit = order ? getCasheaReturnCredit(data) : null;
  const credit = casheaCredit?.items ?? { usd: data.credit_usd, ves: data.credit_ves };
  const adjustment = casheaCredit?.adjustment;
  const purchase = sale ? { usd: sale.total_usd, ves: sale.total_ves } : getReturnPurchaseTotals(data);
  const exitMovements = sale?.transactions?.length
    ? sale.transactions.map((transaction) => ({
        id: transaction.id,
        kind: "exit" as const,
        product: transaction.products,
        quantity: transaction.quantity,
        unitPriceUsd: null as number | null,
        totalUsd: transaction.total_usd ?? 0,
        totalVes: transaction.total_ves ?? 0,
        originTransaction: null as ReturnItemOriginTransaction | null,
        subsequentReturns: [] as ReturnSubsequentReturnLink[],
      }))
    : data.transactions.map((transaction) => ({
        id: transaction.id,
        kind: "exit" as const,
        product: transaction.products,
        quantity: transaction.quantity,
        unitPriceUsd: transaction.price_usd,
        totalUsd: transaction.total_usd ?? 0,
        totalVes: transaction.total_ves ?? 0,
        originTransaction: null as ReturnItemOriginTransaction | null,
        subsequentReturns: transaction.subsequent_return_items ?? [],
      }));
  const movements = [
    ...data.return_items.map((item) => ({
      id: item.id,
      kind: "entry" as const,
      product: item.products,
      quantity: item.quantity,
      unitPriceUsd: item.price_usd,
      totalUsd: item.price_usd * item.quantity,
      totalVes: item.price_ves * item.quantity,
      originTransaction: item.origin_transaction ?? null,
      subsequentReturns: [] as ReturnSubsequentReturnLink[],
    })),
    ...exitMovements,
  ];

  const linkedOrigins = getReturnLinkedOrigins(data);
  const canReturnExchangeDeliveries = canOperate && hasReturnableExchangeDeliveries(data);

  const hasCasheaBreakdown = Boolean(order || newCasheaOrder);
  const hasLinkedNav = Boolean(
    order ||
    newCasheaOrder ||
    sale ||
    linkedOrigins.sales.length > 0 ||
    linkedOrigins.exchanges.length > 0 ||
    canReturnExchangeDeliveries,
  );

  return (
    <div className="bg-muted/25 border-t px-3 py-3 md:px-4">
      <div className="bg-background overflow-hidden rounded-md border">
        <ScrollShadow
          containerClassName="w-full"
          className="custom-scrollbar overflow-x-auto"
          role="region"
          aria-label="Movimientos y resumen de la devolución"
          tabIndex={0}
        >
          <div className="min-w-[42rem]">
            <Table density="compact" scrollShadow={false}>
              <TableHeader>
                <TableRow className="bg-muted/35 hover:bg-muted/35">
                  <TableHead>Movimiento</TableHead>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">USD</TableHead>
                  <TableHead className="text-right">Bs.</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((movement, index) => (
                  <TableRow
                    key={`${movement.kind}-${movement.id}`}
                    className={index % 2 === 1 ? "bg-table-stripe" : ""}
                  >
                    <TableCell>
                      <ReturnMovementBadge kind={movement.kind} />
                    </TableCell>
                    <TableCell className="max-w-80">
                      <div className="flex min-w-0 flex-col">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="product-code shrink-0 text-xs uppercase">{movement.product.code}</span>
                          <OverflowTooltip focusable={false} className="text-muted-foreground">
                            {formatDocumentProductDescription(movement.product)}
                          </OverflowTooltip>
                        </div>
                        {movement.originTransaction && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <OriginLineProvenance origin={movement.originTransaction} />
                            <span className="data-value text-muted-foreground text-[11px]">
                              {formatCurrencyUSD(movement.originTransaction.price_usd)} c/u
                            </span>
                          </div>
                        )}
                        {movement.subsequentReturns.length > 0 && (
                          <SubsequentReturnsLineNote links={movement.subsequentReturns} />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-value text-right font-medium">{movement.quantity}</TableCell>
                    <TableCell className="data-value text-right font-medium">
                      <span className="inline-flex items-baseline justify-end gap-1.5">
                        {movement.quantity > 1 && movement.unitPriceUsd != null && (
                          <span className="data-value text-muted-foreground text-[11px] font-normal">
                            {formatCurrencyUSD(movement.unitPriceUsd)} c/u
                          </span>
                        )}
                        <span>{formatCurrencyUSD(movement.totalUsd)}</span>
                      </span>
                    </TableCell>
                    <TableCell className="data-value text-right font-medium">
                      {formatCurrencyVES(movement.totalVes)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <footer aria-label="Resumen de la devolución" className="border-t">
              <div className="bg-muted/10 grid grid-cols-4 divide-x">
                <SummaryCell label="Valor de lo devuelto">
                  <CurrencyPair usd={credit.usd} ves={credit.ves} />
                </SummaryCell>

                <SummaryCell label="Nueva compra">
                  {sale || data.transactions.length > 0 ? (
                    <CurrencyPair usd={purchase.usd} ves={purchase.ves} />
                  ) : (
                    <p className="text-muted-foreground mt-1 text-xs font-medium">No aplica</p>
                  )}
                </SummaryCell>

                <SummaryCell label="Resultado">
                  {outcome.vesAction ? (
                    <SplitReturnOutcome outcome={outcome} />
                  ) : (
                    <>
                      <p className="text-foreground mt-1 text-xs font-medium">{outcome.label}</p>
                      <CurrencyPair usd={outcome.usd} ves={outcome.ves} className={outcome.className} />
                    </>
                  )}
                </SummaryCell>

                <SummaryCell label="Tasa aplicada">
                  <p className="data-value mt-1 text-xs font-semibold">
                    {formatExchangeRate(order?.void_exchange_rate ?? data.exchange_rate)}
                  </p>
                </SummaryCell>
              </div>

              {hasCasheaBreakdown && (
                <div className="bg-muted/15 grid auto-cols-fr grid-flow-col divide-x border-t">
                  {order && (
                    <SummaryCell label="Monto financiado anulado">
                      <CurrencyPair usd={order.financed_usd} ves={convertUsdToVes(order.financed_usd, effectiveRate)} />
                    </SummaryCell>
                  )}
                  {order && order.initial_coupon_usd > 0 && (
                    <SummaryCell label="Cupón de cuota inicial">
                      <CurrencyPair
                        usd={order.initial_coupon_usd}
                        ves={convertUsdToVes(order.initial_coupon_usd, effectiveRate)}
                      />
                    </SummaryCell>
                  )}
                  {newCasheaOrder && (
                    <SummaryCell label="Inicial nueva orden Cashea">
                      <CurrencyPair
                        usd={newCasheaOrder.original_paid_today_usd}
                        ves={convertUsdToVes(newCasheaOrder.original_paid_today_usd, newCasheaOrder.exchange_rate)}
                      />
                    </SummaryCell>
                  )}
                </div>
              )}

              {adjustment && (
                <div className="bg-muted/15 grid grid-cols-2 divide-x border-t">
                  <SummaryCell label="Ajuste al total de la orden">
                    <CurrencyPair usd={adjustment.usd} ves={adjustment.ves} />
                  </SummaryCell>
                  <SummaryCell label="Crédito registrado">
                    <CurrencyPair usd={data.credit_usd} ves={data.credit_ves} />
                  </SummaryCell>
                </div>
              )}

              {data.notes && (
                <div className="border-t px-3 py-2 text-xs">
                  <span className="text-muted-foreground font-medium">Motivo: </span>
                  <span>{data.notes}</span>
                </div>
              )}
            </footer>
          </div>
        </ScrollShadow>
        {hasLinkedNav && (
          <nav
            aria-label="Operaciones vinculadas"
            className="bg-muted/20 flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-3 py-2 text-xs"
          >
            {order && (
              <Link
                to="/receivables/cashea"
                search={{ orderId: order.id, onlyOrder: true }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <CasheaLogoIcon className="size-3.5 rounded-[3px]" />
                <span>
                  Orden Cashea anulada <CasheaOrderNumber value={order.order_number} />
                </span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
            {liveCasheaOrder && (
              <Link
                to="/receivables/cashea"
                search={{ orderId: liveCasheaOrder.id, onlyOrder: true }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <CasheaLogoIcon className="size-3.5 rounded-[3px]" />
                <span>
                  Orden Cashea vigente <CasheaOrderNumber value={liveCasheaOrder.order_number} />
                </span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
            {newCasheaOrder && (
              <Link
                to="/receivables/cashea"
                search={{ orderId: newCasheaOrder.id, onlyOrder: true }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <CasheaLogoIcon className="size-3.5 rounded-[3px]" />
                <span>
                  Nueva orden Cashea <CasheaOrderNumber value={newCasheaOrder.order_number} />
                </span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
            {linkedOrigins.sales.map((linkedSale) => (
              <Link
                key={linkedSale.id}
                to="/transactions"
                search={{ from: linkedSale.date, to: linkedSale.date, saleId: linkedSale.id }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <ReceiptText className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
                <span>Venta original</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ))}
            {linkedOrigins.exchanges.map((linkedExchange) => (
              <Link
                key={linkedExchange.id}
                to="/returns"
                search={{ from: linkedExchange.date, to: linkedExchange.date, returnId: linkedExchange.id }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <IterationCcw className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
                <span>Cambio de origen</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ))}
            {sale && (
              <Link
                to="/transactions"
                search={{ from: sale.date, to: sale.date, saleId: sale.id }}
                className={RELATED_LINK_CLASS_NAME}
              >
                <ReceiptText className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
                <span>Venta de reemplazo</span>
                <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            )}
            {canReturnExchangeDeliveries && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="ml-auto h-7 gap-1.5 text-xs"
                onMouseEnter={() => void preloadReturnModal()}
                onFocus={() => void preloadReturnModal()}
                onClick={() => openReturnModalWithOrigin({ kind: "exchange", returnId: data.id, date: data.date })}
              >
                <IterationCcw className="size-3.5" aria-hidden="true" />
                Devolver o cambiar entrega
              </Button>
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
