import type { CasheaOrderStatus, CasheaVoidReason } from "@/types";

export const casheaStatusFilters = ["pending", "collected", "voided", "all"] as const;

export type CasheaStatusFilter = (typeof casheaStatusFilters)[number];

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
