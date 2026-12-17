import { ConfirmationAmounts, type ConfirmationAmountRow } from "@/components/modals/shared/confirmation-amounts";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { TableHead } from "@/components/ui/table";
import { ReturnMovementBadge } from "@/features/returns";
import { cn } from "@/lib/utils";
import type { CasheaOrder, CasheaOrderInput } from "@/types";
import { formatCurrencyUSD, formatInteger } from "@/utils/formatters";
import { convertUsdToVes, fromCents, toCents } from "@/utils/money";
import { CasheaDialogError, CasheaDialogSummary, CasheaDialogWarning } from "../shared/cashea-dialog-summary";
import { CasheaOrderNumber } from "../shared/cashea-order-primitives";
import {
  getCasheaReturnLineTotalUsd,
  type CasheaReturnDraftItem,
  type CasheaReturnDraftEvaluation,
} from "./cashea-return-draft";

function negateAmount(amount: number | null): number | null {
  if (amount === null) return null;
  return amount === 0 ? 0 : -amount;
}

type CasheaReturnConfirmationStepProps = {
  order: CasheaOrder;
  evaluation: CasheaReturnDraftEvaluation;
  isLiveOrder: boolean;
  isReplacement: boolean;
  isExchange: boolean;
  returnedItems: readonly CasheaReturnDraftItem[];
  exchangeItems: readonly CasheaReturnDraftItem[];
  newCashea: CasheaOrderInput | null;
  note: string;
  hasTodayCashClose: boolean;
  submissionError: string | null;
  cashDirectionRowClassName: string;
  exchangeRate: {
    isReady: boolean;
    value: number;
    displayValue: string;
    statusMessage: string | null;
  };
};

export function CasheaReturnConfirmationStep({
  order,
  evaluation,
  isLiveOrder,
  isReplacement,
  isExchange,
  returnedItems,
  exchangeItems,
  newCashea,
  note,
  hasTodayCashClose,
  submissionError,
  cashDirectionRowClassName,
  exchangeRate,
}: CasheaReturnConfirmationStepProps) {
  const { cashActionLabelVes } = evaluation;
  const financedVes = exchangeRate.isReady ? convertUsdToVes(order.financed_usd, exchangeRate.value) : null;
  const initialCouponVes =
    evaluation.receivableVes !== null && financedVes !== null
      ? fromCents(toCents(evaluation.receivableVes) - toCents(financedVes))
      : null;
  const netCashCreditUsd = fromCents(toCents(evaluation.creditUsd) - toCents(evaluation.receivableUsd));
  const netCashCreditVes =
    evaluation.creditVes !== null && evaluation.receivableVes !== null
      ? fromCents(toCents(evaluation.creditVes) - toCents(evaluation.receivableVes))
      : null;

  const buildCanceledOrderBreakdown = (isSubRow: boolean): ConfirmationAmountRow[] => [
    {
      label: "Valor de lo devuelto",
      usd: evaluation.itemsCreditUsd,
      ves: evaluation.itemsCreditVes,
      isSubRow,
    },
    ...(evaluation.useOrderTotalCredit
      ? [
          {
            label: "Ajuste al total de la orden",
            usd: evaluation.orderTotalAdjustmentUsd,
            ves: evaluation.orderTotalAdjustmentVes,
            isSubRow,
          },
        ]
      : []),
    {
      label: "(-) Monto financiado anulado",
      usd: negateAmount(order.financed_usd),
      ves: negateAmount(financedVes),
      isSubRow,
    },
    ...(order.initial_coupon_usd > 0
      ? [
          {
            label: "(-) Cupón de cuota inicial anulado",
            usd: negateAmount(order.initial_coupon_usd),
            ves: negateAmount(initialCouponVes),
            isSubRow,
          },
        ]
      : []),
  ];

  const confirmationDetails: ConfirmationAmountRow[] = isLiveOrder
    ? [
        { label: "Valor de lo devuelto", usd: evaluation.itemsCreditUsd, ves: evaluation.itemsCreditVes },
        ...(isExchange
          ? [{ label: "Nueva compra", usd: evaluation.exchangeTotalUsd, ves: evaluation.exchangeTotalVes }]
          : []),
      ]
    : isReplacement
      ? [
          { label: "Saldo a favor en caja", usd: netCashCreditUsd, ves: netCashCreditVes },
          ...buildCanceledOrderBreakdown(true),
          ...(newCashea
            ? [
                {
                  label: "Inicial de la nueva orden",
                  usd: newCashea.paid_today_usd,
                  ves: evaluation.newPaidTodayVes,
                },
              ]
            : [{ label: "Nueva compra", usd: evaluation.exchangeTotalUsd, ves: evaluation.exchangeTotalVes }]),
        ]
      : buildCanceledOrderBreakdown(false);

  const confirmFooterNote = !isReplacement ? (
    <p>
      {isLiveOrder
        ? "La orden sigue vigente en Cashea y su monto financiado no cambia."
        : evaluation.matchesOriginalSale
          ? order.initial_coupon_usd > 0
            ? "Corresponde a la Inicial pagada por el cliente (excluye el Monto financiado y el Cupón de cuota inicial anulados)."
            : "Corresponde a la Inicial pagada por el cliente en la venta original."
          : order.initial_coupon_usd > 0
            ? "Calculado como el valor de lo devuelto menos el Monto financiado y el Cupón de cuota inicial anulados."
            : "Calculado como el valor de lo devuelto menos el Monto financiado anulado."}
    </p>
  ) : undefined;

  return (
    <>
      {submissionError && <CasheaDialogError>{submissionError}</CasheaDialogError>}

      <ConfirmationAmounts
        aria-label="Movimiento real en caja"
        details={confirmationDetails}
        totalClassName={cn("text-sm leading-tight", cashDirectionRowClassName)}
        total={{
          label: evaluation.cashActionLabel,
          usd: evaluation.cashAmountUsd,
          ves: cashActionLabelVes ? null : evaluation.cashAmountVes,
        }}
        extraTotals={
          cashActionLabelVes && evaluation.cashAmountVes !== null
            ? [{ label: cashActionLabelVes, usd: null, ves: evaluation.cashAmountVes }]
            : []
        }
        footerNote={confirmFooterNote}
        rate={exchangeRate.isReady ? exchangeRate.displayValue : null}
      />

      <ConfirmedCasheaReturnItems returnedItems={returnedItems} exchangeItems={isExchange ? exchangeItems : []} />

      {newCashea && (
        <CasheaDialogSummary
          variant="card"
          heading="Nueva Orden Cashea"
          headingRight="USD"
          label="Nueva Orden Cashea"
          rows={[
            { label: "N° de orden", value: <CasheaOrderNumber value={newCashea.order_number} /> },
            { label: "Factura", value: newCashea.invoice_number },
            { label: "Inicial", value: formatCurrencyUSD(newCashea.paid_today_usd) },
            { label: "Monto financiado", value: formatCurrencyUSD(newCashea.financed_usd), isKey: true },
          ]}
        />
      )}

      {note.trim() && (
        <p className="text-xs break-words whitespace-pre-wrap">
          <span className="text-muted-foreground font-medium">Nota: </span>
          {note.trim()}
        </p>
      )}

      {hasTodayCashClose && (
        <CasheaDialogWarning role="status">
          <p>
            Hoy ya tiene un Cierre de caja guardado. Al confirmar, recuerda actualizarlo en Cierres de caja para
            reflejar esta operación.
          </p>
        </CasheaDialogWarning>
      )}

      {!exchangeRate.isReady && <p className="text-warning-foreground text-xs">{exchangeRate.statusMessage}</p>}
    </>
  );
}

function ConfirmedCasheaReturnItems({
  returnedItems,
  exchangeItems,
}: {
  returnedItems: readonly CasheaReturnDraftItem[];
  exchangeItems: readonly CasheaReturnDraftItem[];
}) {
  const entryUnits = returnedItems.reduce((sum, item) => sum + item.quantity, 0);
  const exitUnits = exchangeItems.reduce((sum, item) => sum + item.quantity, 0);
  const hasExit = exchangeItems.length > 0;
  const rows = [
    ...returnedItems.map((item) => ({ ...item, kind: "entry" as const })),
    ...exchangeItems.map((item) => ({ ...item, kind: "exit" as const })),
  ];

  const summaryCount = hasExit
    ? `${formatInteger(entryUnits)} entrada · ${formatInteger(exitUnits)} salida`
    : `${formatInteger(entryUnits)} ${entryUnits === 1 ? "unidad" : "unidades"}`;

  return (
    <section className="bg-card overflow-hidden rounded-md border">
      <div className="bg-muted/50 flex min-h-8 items-center justify-between gap-2 border-b px-3">
        <h3 className="operational-label text-muted-foreground">Productos</h3>
        <span className="tabular-value text-muted-foreground text-xs">{summaryCount}</span>
      </div>
      <div className="custom-scrollbar overflow-auto text-xs sm:max-h-48 [&_td]:px-2 [&_td]:py-1.5 sm:[&_td]:px-3 [&_th]:py-1.5 max-sm:[&_th]:px-2">
        <ConfirmDialogLineTable
          header={
            <>
              <TableHead scope="col" className="hidden sm:table-cell">
                Movimiento
              </TableHead>
              <TableHead scope="col">Producto</TableHead>
              <TableHead scope="col" className="text-right">
                Cant.
              </TableHead>
              <TableHead scope="col" className="text-right">
                Importe USD
              </TableHead>
            </>
          }
        >
          {rows.map((item) => (
            <ConfirmDialogLineRow key={`${item.kind}:${item.productId}:${item.unitPriceUsd}`}>
              <td className="hidden align-middle whitespace-nowrap sm:table-cell">
                <ReturnMovementBadge kind={item.kind} />
              </td>
              <td className="min-w-0 align-middle">
                <ModalProductIdentity code={item.code} description={item.description} />
                <div className="mt-1 sm:hidden">
                  <ReturnMovementBadge kind={item.kind} />
                </div>
              </td>
              <td className="tabular-value text-right align-middle font-medium">{item.quantity}</td>
              <td className="data-value text-right align-middle font-medium whitespace-nowrap">
                {formatCurrencyUSD(getCasheaReturnLineTotalUsd(item))}
              </td>
            </ConfirmDialogLineRow>
          ))}
        </ConfirmDialogLineTable>
      </div>
    </section>
  );
}
