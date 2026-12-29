import type {
  AdjustedCasheaOrderReceipt,
  AttachedCasheaOrderReceipt,
  CasheaCashCloseOrder,
  CasheaDepositReceipt,
  CasheaDepositWithOrders,
  CasheaOrder,
  CasheaOrderAdjustmentAudit,
  CasheaOrderDetail,
  RevertedCasheaDepositReceipt,
  VoidedCasheaOrderReceipt,
} from "@/types";
import type { Database, Json } from "@/types/supabase";

export type ApiOrderViewRow = Database["api"]["Views"]["cashea_orders"]["Row"];
export type ApiAttachedOrderRow = Database["api"]["Functions"]["attach_cashea_order"]["Returns"][number];
export type ApiAdjustedOrderRow = Database["api"]["Functions"]["adjust_cashea_order"]["Returns"][number];
export type ApiVoidedOrderRow = Database["api"]["Functions"]["void_cashea_order"]["Returns"][number];
export type ApiReconciliationOrderRow =
  Database["api"]["Functions"]["get_cashea_orders_for_reconciliation"]["Returns"][number];
export type ApiDepositRow = Database["api"]["Functions"]["get_cashea_deposit"]["Returns"][number];
export type ApiDepositReceiptRow = Database["api"]["Functions"]["register_cashea_deposit"]["Returns"][number];
export type ApiRevertedDepositReceiptRow = Database["api"]["Functions"]["revert_cashea_deposit"]["Returns"][number];
export type ApiOrderDetailRow = Omit<CasheaOrder, "deposit"> & {
  deposit: CasheaOrderDetail["deposit"];
  adjustments: NonNullable<CasheaOrderDetail["activity"]>["adjustments"];
  deposit_reversals: NonNullable<CasheaOrderDetail["activity"]>["depositReversals"];
  void_operator: CasheaOrderDetail["void_operator"];
};
export type ApiCashCloseOrderRow = Omit<CasheaOrder, "deposit"> & {
  paid_today_ves?: number;
  receivable_ves?: number;
  report_business_id: string | null;
  report_business_name: string | null;
  sale_lines: NonNullable<CasheaCashCloseOrder["sale"]>["transactions"] | null;
  sale_total_ves: number | null;
  has_adjustments: boolean;
  preserves_sale_billed_total: boolean;
};

type ApiReconciliationDepositPayload = {
  report_business_id: string | null;
  report_business: { name: string } | null;
  original_net_usd: number | null;
  expected_net_usd: number;
  report_adjustments: Json | null;
  adjustment_note: string | null;
  orders_count: number;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function parseAdjustmentAudit(value: Json): CasheaOrderAdjustmentAudit {
  const errorMessage = "Respuesta inválida del ajuste de orden Cashea";
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(errorMessage);
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.id !== "string" ||
    typeof record.created_at !== "string" ||
    typeof record.note !== "string" ||
    typeof record.previous_order_number !== "string" ||
    typeof record.new_order_number !== "string" ||
    typeof record.previous_invoice_number !== "string" ||
    typeof record.new_invoice_number !== "string" ||
    !isFiniteNumber(record.previous_total_usd) ||
    !isFiniteNumber(record.new_total_usd) ||
    !isFiniteNumber(record.previous_paid_today_usd) ||
    !isFiniteNumber(record.new_paid_today_usd) ||
    !isFiniteNumber(record.previous_financed_usd) ||
    !isFiniteNumber(record.new_financed_usd) ||
    !isNullableNumber(record.previous_coupon_usd) ||
    !isNullableNumber(record.new_coupon_usd) ||
    !isNullableNumber(record.previous_initial_coupon_usd) ||
    !isNullableNumber(record.new_initial_coupon_usd)
  ) {
    throw new Error(errorMessage);
  }

  const rawOperator = record.operator;
  const operator =
    rawOperator &&
    typeof rawOperator === "object" &&
    !Array.isArray(rawOperator) &&
    typeof (rawOperator as Record<string, unknown>).fullname === "string"
      ? { fullname: (rawOperator as Record<string, string>).fullname }
      : null;

  return {
    id: record.id,
    created_at: record.created_at,
    created_by: typeof record.created_by === "string" ? record.created_by : null,
    operator,
    note: record.note,
    previous_order_number: record.previous_order_number,
    new_order_number: record.new_order_number,
    previous_invoice_number: record.previous_invoice_number,
    new_invoice_number: record.new_invoice_number,
    previous_total_usd: record.previous_total_usd,
    new_total_usd: record.new_total_usd,
    previous_paid_today_usd: record.previous_paid_today_usd,
    new_paid_today_usd: record.new_paid_today_usd,
    previous_financed_usd: record.previous_financed_usd,
    new_financed_usd: record.new_financed_usd,
    previous_coupon_usd: record.previous_coupon_usd,
    new_coupon_usd: record.new_coupon_usd,
    previous_initial_coupon_usd: record.previous_initial_coupon_usd,
    new_initial_coupon_usd: record.new_initial_coupon_usd,
  };
}

function toReconciliationDeposit(raw: Json | null): CasheaOrder["deposit"] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const payload = raw as Partial<ApiReconciliationDepositPayload>;
  if (typeof payload.expected_net_usd !== "number" || typeof payload.orders_count !== "number") {
    throw new Error("Respuesta inválida del depósito en conciliación Cashea");
  }
  return {
    report_business_id: payload.report_business_id ?? null,
    report_business: payload.report_business ?? null,
    original_net_usd: payload.original_net_usd ?? null,
    expected_net_usd: payload.expected_net_usd,
    report_adjustments: payload.report_adjustments ?? null,
    adjustment_note: payload.adjustment_note ?? null,
    orders_count: payload.orders_count,
  };
}

export function toReportOriginDeposit(reportBusinessId: string | null, reportBusinessName: string | null) {
  if (!reportBusinessId) return null;
  return {
    report_business_id: reportBusinessId,
    report_business: reportBusinessName ? { name: reportBusinessName } : null,
  };
}

type CasheaOrderFieldsRow = Omit<ApiOrderViewRow, "report_business_id" | "report_business_name">;

function toCasheaOrderFields(row: CasheaOrderFieldsRow, errorMessage: string): Omit<CasheaOrder, "deposit"> {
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
    throw new Error(errorMessage);
  }

  return {
    id: row.id,
    business_id: row.business_id,
    sale_id: row.sale_id ?? null,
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
    iva_pct: row.iva_pct ?? null,
    islr_pct: row.islr_pct ?? null,
    advance_discount_usd: row.advance_discount_usd,
    expected_net_usd: row.expected_net_usd,
    status: row.status,
    deposit_id: row.deposit_id ?? null,
    collected_at: row.collected_at ?? null,
    voided_at: row.voided_at ?? null,
    voided_by: row.voided_by ?? null,
    void_reason: row.void_reason ?? null,
    void_note: row.void_note ?? null,
    created_by: row.created_by,
    created_at: row.created_at,
    attached_at: row.attached_at ?? null,
    void_exchange_rate: row.void_exchange_rate ?? null,
    sale_total_usd: row.sale_total_usd ?? null,
    discrepancy_usd: row.discrepancy_usd ?? null,
    has_pending_discrepancy: Boolean(row.has_pending_discrepancy),
    has_adjustments: Boolean(row.has_adjustments),
  };
}

export function toCasheaOrder(row: ApiOrderViewRow): CasheaOrder {
  return {
    ...toCasheaOrderFields(row, "Respuesta inválida de orden Cashea"),
    deposit: toReportOriginDeposit(row.report_business_id, row.report_business_name),
  };
}

export function toReconciliationCasheaOrder(row: ApiReconciliationOrderRow): CasheaOrder {
  return {
    ...toCasheaOrderFields(row, "Respuesta inválida de orden Cashea para conciliación"),
    deposit: toReconciliationDeposit(row.deposit),
  };
}

export function toCasheaDepositWithOrders(row: ApiDepositRow): CasheaDepositWithOrders {
  if (!row.id || !row.business_id || !row.deposit_date || !row.created_by || !row.created_at) {
    throw new Error("Respuesta inválida de depósito Cashea");
  }

  const orders = Array.isArray(row.orders)
    ? row.orders.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.order_number !== "string") {
          throw new Error("Respuesta inválida de las órdenes del depósito Cashea");
        }
        return { order_number: item.order_number };
      })
    : [];

  return {
    id: row.id,
    business_id: row.business_id,
    deposit_date: row.deposit_date,
    received_ves: row.received_ves,
    applied_rate: row.applied_rate ?? null,
    original_net_usd: row.original_net_usd ?? null,
    expected_net_usd: row.expected_net_usd,
    implied_rate: row.implied_rate ?? null,
    difference_usd: row.difference_usd ?? null,
    reference: row.reference ?? null,
    report_business_id: row.report_business_id ?? null,
    report_business_name: row.report_business_name ?? null,
    report_adjustments: row.report_adjustments ?? null,
    adjustment_note: row.adjustment_note ?? null,
    created_by: row.created_by,
    created_by_fullname: row.created_by_fullname ?? null,
    created_at: row.created_at,
    reverted_at: row.reverted_at ?? null,
    reverted_by: row.reverted_by ?? null,
    reverted_by_fullname: row.reverted_by_fullname ?? null,
    revert_note: row.revert_note ?? null,
    cashea_orders: orders,
  };
}

type DepositReceiptFieldsRow = Omit<ApiDepositReceiptRow, "order_ids">;

function toCasheaDepositReceiptFields(
  row: DepositReceiptFieldsRow,
  errorMessage: string,
): Omit<CasheaDepositReceipt, "order_ids"> {
  if (!row.deposit_id || !row.business_id || !row.deposit_date || !row.created_by || !row.created_at) {
    throw new Error(errorMessage);
  }

  return {
    deposit_id: row.deposit_id,
    business_id: row.business_id,
    deposit_date: row.deposit_date,
    received_ves: row.received_ves,
    applied_rate: row.applied_rate ?? null,
    original_net_usd: row.original_net_usd ?? null,
    expected_net_usd: row.expected_net_usd,
    implied_rate: row.implied_rate ?? null,
    difference_usd: row.difference_usd ?? null,
    reference: row.reference ?? null,
    report_business_id: row.report_business_id ?? null,
    report_adjustments: row.report_adjustments ?? null,
    adjustment_note: row.adjustment_note ?? null,
    created_by: row.created_by,
    created_at: row.created_at,
  };
}

export function toCasheaDepositReceipt(row: ApiDepositReceiptRow): CasheaDepositReceipt {
  const errorMessage = "Respuesta inválida al registrar el depósito Cashea";
  if (!Array.isArray(row.order_ids)) {
    throw new Error(errorMessage);
  }

  return {
    ...toCasheaDepositReceiptFields(row, errorMessage),
    order_ids: row.order_ids,
  };
}

export function toRevertedCasheaDepositReceipt(row: ApiRevertedDepositReceiptRow): RevertedCasheaDepositReceipt {
  const errorMessage = "Respuesta inválida al revertir el depósito Cashea";
  if (!row.reverted_at || !row.reverted_by || !row.revert_note || !Array.isArray(row.reopened_order_ids)) {
    throw new Error(errorMessage);
  }

  return {
    ...toCasheaDepositReceiptFields(row, errorMessage),
    reverted_at: row.reverted_at,
    reverted_by: row.reverted_by,
    revert_note: row.revert_note,
    reopened_order_ids: row.reopened_order_ids,
  };
}

type ApiOrderReceiptBaseRow = Omit<ApiAttachedOrderRow, "attached_at"> & {
  attached_at: string | null;
};

function toCasheaOrderReceiptBase(
  row: ApiOrderReceiptBaseRow,
  errorMessage: string,
): Omit<AttachedCasheaOrderReceipt, "attached_at"> & { attached_at: string | null } {
  if (!row.id || !row.business_id || !row.sale_id || !row.order_number || !row.invoice_number) {
    throw new Error(errorMessage);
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
    attached_at: row.attached_at ?? null,
    sale_total_usd: row.sale_total_usd ?? null,
    discrepancy_usd: row.discrepancy_usd ?? null,
    has_pending_discrepancy: Boolean(row.has_pending_discrepancy),
  };
}

export function toAttachedCasheaOrderReceipt(row: ApiAttachedOrderRow): AttachedCasheaOrderReceipt {
  const errorMessage = "Respuesta inválida al asociar la orden Cashea";
  if (!row.attached_at) {
    throw new Error(errorMessage);
  }

  return {
    ...toCasheaOrderReceiptBase(row, errorMessage),
    attached_at: row.attached_at,
  };
}

export function toAdjustedCasheaOrderReceipt(row: ApiAdjustedOrderRow): AdjustedCasheaOrderReceipt {
  return {
    ...toCasheaOrderReceiptBase(row, "Respuesta inválida al ajustar la orden Cashea"),
    adjustment: parseAdjustmentAudit(row.adjustment),
  };
}

export function toVoidedCasheaOrderReceipt(row: ApiVoidedOrderRow): VoidedCasheaOrderReceipt {
  if (
    !row.id ||
    !row.business_id ||
    !row.order_number ||
    !row.invoice_number ||
    !row.voided_at ||
    !row.voided_by ||
    !row.void_reason ||
    !row.void_note
  ) {
    throw new Error("Respuesta inválida al anular la orden Cashea");
  }

  return {
    id: row.id,
    business_id: row.business_id,
    sale_id: row.sale_id ?? null,
    sale_date: row.sale_date,
    order_number: row.order_number,
    invoice_number: row.invoice_number,
    total_usd: row.total_usd,
    paid_today_usd: row.paid_today_usd,
    financed_usd: row.financed_usd,
    coupon_usd: row.coupon_usd,
    initial_coupon_usd: row.initial_coupon_usd,
    receivable_usd: row.receivable_usd,
    status: row.status,
    voided_at: row.voided_at,
    voided_by: row.voided_by,
    void_reason: row.void_reason,
    void_note: row.void_note,
    void_exchange_rate: row.void_exchange_rate ?? null,
    can_reattach: Boolean(row.can_reattach),
  };
}
