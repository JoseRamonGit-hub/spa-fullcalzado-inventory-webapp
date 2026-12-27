import type { AttachedCasheaOrderReceipt, CasheaCashCloseOrder, CasheaOrder, CasheaOrderDetail } from "@/types";
import type { Database } from "@/types/supabase";

export type ApiOrderViewRow = Database["api"]["Views"]["cashea_orders"]["Row"];
export type ApiAttachedOrderRow = Database["api"]["Functions"]["attach_cashea_order"]["Returns"][number];
export type ApiOrderDetailRow = Omit<CasheaOrder, "deposit"> & {
  deposit: CasheaOrderDetail["deposit"];
  adjustments: NonNullable<CasheaOrderDetail["activity"]>["adjustments"];
  deposit_reversals: NonNullable<CasheaOrderDetail["activity"]>["depositReversals"];
};
export type ApiCashCloseOrderRow = Omit<CasheaOrder, "deposit"> & {
  paid_today_ves?: number;
  receivable_ves?: number;
  report_business_id: string | null;
  report_business_name: string | null;
  sale_lines: NonNullable<CasheaCashCloseOrder["sale"]>["transactions"] | null;
  sale_total_ves: number | null;
};

export function toReportOriginDeposit(reportBusinessId: string | null, reportBusinessName: string | null) {
  if (!reportBusinessId) return null;
  return {
    report_business_id: reportBusinessId,
    report_business: reportBusinessName ? { name: reportBusinessName } : null,
  };
}

export function toCasheaOrder(row: ApiOrderViewRow): CasheaOrder {
  if (
    !row.id ||
    !row.business_id ||
    !row.sale_date ||
    row.exchange_rate === null ||
    !row.order_number ||
    !row.invoice_number ||
    row.total_usd === null ||
    row.paid_today_usd === null ||
    row.financed_usd === null ||
    row.coupon_usd === null ||
    row.initial_coupon_usd === null ||
    row.receivable_usd === null ||
    row.service_fee_pct === null ||
    row.advance_fee_pct === null ||
    row.advance_discount_usd === null ||
    row.expected_net_usd === null ||
    !row.status ||
    !row.created_by ||
    !row.created_at
  ) {
    throw new Error("Respuesta inválida de orden Cashea");
  }

  return {
    id: row.id,
    business_id: row.business_id,
    sale_id: row.sale_id,
    sale_date: row.sale_date,
    exchange_rate: row.exchange_rate,
    order_number: row.order_number,
    invoice_number: row.invoice_number,
    total_usd: row.total_usd,
    paid_today_usd: row.paid_today_usd,
    financed_usd: row.financed_usd,
    coupon_usd: row.coupon_usd,
    initial_coupon_usd: row.initial_coupon_usd,
    receivable_usd: row.receivable_usd,
    service_fee_pct: row.service_fee_pct,
    advance_fee_pct: row.advance_fee_pct,
    iva_pct: row.iva_pct,
    islr_pct: row.islr_pct,
    advance_discount_usd: row.advance_discount_usd,
    expected_net_usd: row.expected_net_usd,
    status: row.status,
    deposit_id: row.deposit_id,
    collected_at: row.collected_at,
    voided_at: row.voided_at,
    voided_by: row.voided_by,
    void_reason: row.void_reason,
    void_note: row.void_note,
    created_by: row.created_by,
    created_at: row.created_at,
    attached_at: row.attached_at,
    void_exchange_rate: row.void_exchange_rate,
    sale_total_usd: row.sale_total_usd,
    discrepancy_usd: row.discrepancy_usd,
    has_pending_discrepancy: Boolean(row.has_pending_discrepancy),
    deposit: toReportOriginDeposit(row.report_business_id, row.report_business_name),
  };
}

export function toAttachedCasheaOrderReceipt(row: ApiAttachedOrderRow): AttachedCasheaOrderReceipt {
  if (!row.id || !row.business_id || !row.sale_id || !row.order_number || !row.invoice_number || !row.attached_at) {
    throw new Error("Respuesta inválida al asociar la orden Cashea");
  }

  return {
    id: row.id,
    business_id: row.business_id,
    sale_id: row.sale_id,
    sale_date: row.sale_date,
    exchange_rate: row.exchange_rate,
    order_number: row.order_number,
    invoice_number: row.invoice_number,
    total_usd: row.total_usd,
    paid_today_usd: row.paid_today_usd,
    financed_usd: row.financed_usd,
    coupon_usd: row.coupon_usd,
    initial_coupon_usd: row.initial_coupon_usd,
    receivable_usd: row.receivable_usd,
    service_fee_pct: row.service_fee_pct,
    advance_fee_pct: row.advance_fee_pct,
    iva_pct: row.iva_pct,
    islr_pct: row.islr_pct,
    advance_discount_usd: row.advance_discount_usd,
    expected_net_usd: row.expected_net_usd,
    status: row.status,
    created_by: row.created_by,
    created_at: row.created_at,
    attached_at: row.attached_at,
    sale_total_usd: row.sale_total_usd ?? null,
    discrepancy_usd: row.discrepancy_usd ?? null,
    has_pending_discrepancy: Boolean(row.has_pending_discrepancy),
  };
}
