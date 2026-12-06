import type { CasheaOrderStatus, CasheaStatusFilter, CasheaVoidReason } from "@/types";

export type { CasheaStatusFilter };

export const casheaStatusFilters = [
  "pending",
  "collected",
  "voided",
  "all",
] as const satisfies readonly CasheaStatusFilter[];

const casheaStatusFilterSet: ReadonlySet<string> = new Set(casheaStatusFilters);

export function isCasheaStatusFilter(value: string): value is CasheaStatusFilter {
  return casheaStatusFilterSet.has(value);
}

export const DEFAULT_CASHEA_STATUS_FILTER: CasheaStatusFilter = "pending";

export const CASHEA_DEFAULT_PERIOD_DAYS = 30;

export const casheaStatusFilterLabels: Record<CasheaStatusFilter, string> = {
  pending: "Pendientes",
  collected: "Cobradas",
  voided: "Anuladas",
  all: "Todas",
};

export const casheaOrderStatusLabels: Record<CasheaOrderStatus, string> = {
  pending: "Pendiente",
  collected: "Cobrada",
  voided: "Anulada",
};

export const casheaOrderStatusBadgeVariants: Record<CasheaOrderStatus, "warning" | "success" | "destructive"> = {
  pending: "warning",
  collected: "success",
  voided: "destructive",
};

export const casheaVoidReasonLabels: Record<CasheaVoidReason, string> = {
  customer_return: "Devolución del cliente",
  registration_error: "Error de registro",
};

export function getCasheaDefaultPeriodLabel(status: CasheaStatusFilter) {
  return status === "pending" ? "Cualquier fecha" : `Últimos ${CASHEA_DEFAULT_PERIOD_DAYS} días`;
}
