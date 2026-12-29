import { beforeEach, describe, expect, it, vi } from "vitest";
import { casheaService } from "./cashea-service";

const request = vi.hoisted(() => vi.fn<typeof fetch>());

vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://inventory.test", "test", {
      global: { fetch: request },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
});

function getCall(index = 0) {
  const [input, init] = request.mock.calls[index];
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
  const headers = new Headers(init?.headers);
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
  return { url, headers, method: init?.method ?? "GET", body };
}

const baseReconciliationRow = {
  id: "order-1",
  business_id: "business-1",
  sale_id: "sale-1",
  sale_date: "2026-11-25",
  exchange_rate: 80,
  order_number: "6400685",
  invoice_number: "1001",
  total_usd: 89,
  paid_today_usd: 31.6,
  financed_usd: 53.4,
  coupon_usd: 10,
  initial_coupon_usd: 4,
  receivable_usd: 57.4,
  service_fee_pct: 4,
  advance_fee_pct: 4,
  iva_pct: 16,
  islr_pct: 2,
  advance_discount_usd: 2.14,
  expected_net_usd: 51.2,
  status: "pending" as const,
  deposit_id: null,
  collected_at: null,
  voided_at: null,
  voided_by: null,
  void_reason: null,
  void_note: null,
  created_by: "user-1",
  created_at: "2026-11-25T15:00:00Z",
  attached_at: null,
  void_exchange_rate: null,
  sale_total_usd: 89,
  discrepancy_usd: 0,
  has_pending_discrepancy: false,
  has_adjustments: false,
};

describe("casheaService (depósitos y conciliación api)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("consulta api.get_cashea_orders_for_reconciliation normalizando números y adaptando auditoría de depósito", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          ...baseReconciliationRow,
          status: "collected",
          deposit_id: "dep-1",
          collected_at: "2026-11-26T15:00:00Z",
          deposit: {
            report_business_id: "business-2",
            report_business: { name: "Tienda B" },
            original_net_usd: 51.2,
            expected_net_usd: 51.68,
            report_adjustments: { iva_withheld: 0.48 },
            adjustment_note: "Ajuste verificado",
            orders_count: 2,
          },
        },
      ]),
    );

    const orders = await casheaService.getOrdersForReconciliation("business-1", {
      orderNumbers: [" 252095274 ", "#252095274", "#252241702", ""],
      from: "2026-11-23",
      to: "2026-11-29",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/get_cashea_orders_for_reconciliation");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_from: "2026-11-23",
      p_to: "2026-11-29",
      p_order_numbers: ["252095274", "252241702"],
    });
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      id: "order-1",
      deposit_id: "dep-1",
      deposit: {
        report_business_id: "business-2",
        report_business: { name: "Tienda B" },
        original_net_usd: 51.2,
        expected_net_usd: 51.68,
        report_adjustments: { iva_withheld: 0.48 },
        adjustment_note: "Ajuste verificado",
        orders_count: 2,
      },
    });
  });

  it("consulta api.get_cashea_deposit y adapta las órdenes del depósito y sus datos de auditoría", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        id: "dep-1",
        business_id: "business-1",
        deposit_date: "2026-12-08",
        received_ves: 2427.2,
        applied_rate: 40,
        original_net_usd: null,
        expected_net_usd: 60.68,
        implied_rate: 40,
        difference_usd: 0,
        reference: "REF-6068",
        report_business_id: null,
        report_business_name: null,
        report_adjustments: null,
        adjustment_note: null,
        created_by: "admin-1",
        created_by_fullname: "Maria Admin",
        created_at: "2026-12-08T15:00:00Z",
        reverted_at: null,
        reverted_by: null,
        reverted_by_fullname: null,
        revert_note: null,
        orders: [
          { id: "o-1", order_number: "252095274" },
          { id: "o-2", order_number: "252241702" },
        ],
      }),
    );

    const deposit = await casheaService.getDeposit("business-1", "dep-1");
    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/get_cashea_deposit");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({ p_business_id: "business-1", p_deposit_id: "dep-1" });
    expect(deposit).toMatchObject({
      id: "dep-1",
      expected_net_usd: 60.68,
      received_ves: 2427.2,
      created_by_fullname: "Maria Admin",
      cashea_orders: [{ order_number: "252095274" }, { order_number: "252241702" }],
    });
  });

  it("registra un depósito individual mediante api.register_cashea_deposit con clave de reintento y neto original", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        deposit_id: "dep-6068",
        business_id: "business-1",
        deposit_date: "2026-12-08",
        received_ves: 2427.2,
        applied_rate: 40,
        original_net_usd: null,
        expected_net_usd: 60.68,
        implied_rate: 40,
        difference_usd: 0,
        reference: "REF-6068",
        report_business_id: null,
        report_adjustments: null,
        adjustment_note: null,
        created_by: "admin-1",
        created_at: "2026-12-08T15:00:00Z",
        order_ids: ["o-1", "o-2"],
      }),
    );

    const receipt = await casheaService.registerDeposit("business-1", {
      requestId: "req-dep-1",
      orderIds: ["o-1", "o-2"],
      receivedVes: 2427.2,
      depositDate: "2026-12-08",
      appliedRate: 40,
      reference: "REF-6068",
      expectedOriginalNetUsd: 60.68,
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/register_cashea_deposit");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-dep-1",
      p_order_ids: ["o-1", "o-2"],
      p_received_ves: 2427.2,
      p_deposit_date: "2026-12-08",
      p_applied_rate: 40,
      p_reference: "REF-6068",
      p_expected_original_net_usd: 60.68,
    });
    expect(receipt).toMatchObject({
      deposit_id: "dep-6068",
      expected_net_usd: 60.68,
      implied_rate: 40,
      difference_usd: 0,
      order_ids: ["o-1", "o-2"],
    });
  });

  it("envía conciliación con y sin ajustes a api.register_cashea_deposits con clave de reintento y neto original", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          deposit_id: "dep-adj-1",
          business_id: "b",
          deposit_date: "2026-12-08",
          received_ves: 35372,
          applied_rate: 40,
          original_net_usd: 874.8,
          expected_net_usd: 884.3,
          implied_rate: 40,
          difference_usd: 0,
          reference: "R",
          report_business_id: null,
          report_adjustments: { iva_withheld: 9.5 },
          adjustment_note: "Excepción",
          created_by: "admin-1",
          created_at: "2026-12-08T15:00:00Z",
          order_ids: ["o"],
        },
      ]),
    );

    const receipts = await casheaService.registerDepositsAcrossBusinesses({
      requestId: "req-multi-1",
      reportBusinessId: "b",
      entries: [
        {
          businessId: "b",
          orderIds: ["o"],
          receivedVes: 35372,
          originalNetUsd: 874.8,
          adjustments: { iva_withheld: 9.5 },
        },
      ],
      totalReceivedVes: 35372,
      depositDate: "2026-12-08",
      appliedRate: 40,
      reference: "R",
      adjustments: { iva_withheld: 9.5 },
      adjustmentNote: "Excepción",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/register_cashea_deposits");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_report_business_id: "b",
      p_request_id: "req-multi-1",
      p_entries: [
        {
          business_id: "b",
          order_ids: ["o"],
          received_ves: 35372,
          original_net_usd: 874.8,
          adjustments: { iva_withheld: 9.5 },
        },
      ],
      p_total_received_ves: 35372,
      p_deposit_date: "2026-12-08",
      p_applied_rate: 40,
      p_reference: "R",
      p_adjustments: { iva_withheld: 9.5 },
      p_adjustment_note: "Excepción",
    });
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({
      deposit_id: "dep-adj-1",
      original_net_usd: 874.8,
      expected_net_usd: 884.3,
    });
  });

  it("revierte un depósito mediante api.revert_cashea_deposit con clave de reintento y devuelve la auditoría", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        deposit_id: "dep-1",
        business_id: "business-1",
        deposit_date: "2026-12-08",
        received_ves: 2427.2,
        applied_rate: 40,
        original_net_usd: null,
        expected_net_usd: 60.68,
        implied_rate: 40,
        difference_usd: 0,
        reference: "REF-6068",
        report_business_id: null,
        report_adjustments: null,
        adjustment_note: null,
        created_by: "admin-1",
        created_at: "2026-12-08T15:00:00Z",
        reverted_at: "2026-12-09T10:00:00Z",
        reverted_by: "admin-1",
        revert_note: "Monto equivocado",
        reopened_order_ids: ["o-1", "o-2"],
      }),
    );

    const receipt = await casheaService.revertDeposit("business-1", {
      requestId: "req-rev-1",
      depositId: "dep-1",
      note: "Monto equivocado",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/revert_cashea_deposit");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-rev-1",
      p_deposit_id: "dep-1",
      p_note: "Monto equivocado",
    });
    expect(receipt).toMatchObject({
      deposit_id: "dep-1",
      revert_note: "Monto equivocado",
      reopened_order_ids: ["o-1", "o-2"],
    });
  });
});
