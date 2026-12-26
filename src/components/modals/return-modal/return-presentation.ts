import type { ConfirmationAmountRow } from "@/components/modals/shared/confirmation-amounts";
import { deliveryKindLabels } from "@/features/returns";
import { formatCurrencyUSD } from "@/utils/formatters";
import type { PendingReturnItem, ReturnSummary } from "./types";

export function formatPendingReturnOrigin(
  item: Pick<PendingReturnItem, "originDeliveryKind" | "priceUsd">,
): string | undefined {
  return item.originDeliveryKind
    ? `Origen: ${deliveryKindLabels[item.originDeliveryKind]} · ${formatCurrencyUSD(item.priceUsd)} c/u`
    : undefined;
}

export type ReturnPresentation = {
  isExchange: boolean;
  outcomeLabel: "Sin resultado" | "Tienda devuelve" | "Cliente paga" | "Cambio exacto";
  differenceUsd: number;
  differenceVes: number;
  differenceClassName: "text-success" | "text-destructive" | "text-foreground";
  actionLabel: "Registrar cambio" | "Registrar devolución";
  confirmTitle: "Confirmar cambio" | "Confirmar devolución";
};

export function getReturnPresentation(summary: ReturnSummary, hasReturnItems: boolean): ReturnPresentation {
  const isExchange = summary.returnType === "exchange";
  const outcomeLabel = !hasReturnItems
    ? "Sin resultado"
    : !isExchange || summary.differenceUsd < 0
      ? "Tienda devuelve"
      : summary.differenceUsd > 0
        ? "Cliente paga"
        : "Cambio exacto";
  const differenceClassName = !hasReturnItems
    ? "text-foreground"
    : summary.differenceUsd > 0
      ? "text-success"
      : summary.differenceUsd < 0
        ? "text-destructive"
        : "text-foreground";

  return {
    isExchange,
    outcomeLabel,
    differenceUsd: hasReturnItems ? Math.abs(summary.differenceUsd) : 0,
    differenceVes: hasReturnItems ? Math.abs(summary.differenceVes) : 0,
    differenceClassName,
    actionLabel: isExchange ? "Registrar cambio" : "Registrar devolución",
    confirmTitle: isExchange ? "Confirmar cambio" : "Confirmar devolución",
  };
}

export function getReturnAmountDetails(summary: ReturnSummary, isExchangeRateReady: boolean): ConfirmationAmountRow[] {
  const details: ConfirmationAmountRow[] = [
    {
      label: "Valor de lo devuelto",
      usd: summary.creditUsd,
      ves: isExchangeRateReady ? summary.creditVes : null,
    },
  ];

  if (summary.returnType === "exchange") {
    details.push({
      label: "Nueva compra",
      usd: summary.newPurchaseUsd,
      ves: isExchangeRateReady ? summary.newPurchaseVes : null,
    });
  }

  return details;
}

export function getReturnPermissionBlock(
  summary: Pick<ReturnSummary, "returnType" | "differenceUsd">,
  { canOperate, canRefund }: { canOperate: boolean; canRefund: boolean },
): string | null {
  if (!canOperate) return "Tu sesión ya no tiene permisos operativos.";
  if (canRefund) return null;
  if (summary.returnType === "refund") return "Solo un administrador puede procesar devoluciones.";
  if (summary.differenceUsd < 0) return "Solo un administrador puede procesar cambios con saldo a favor.";
  return null;
}
