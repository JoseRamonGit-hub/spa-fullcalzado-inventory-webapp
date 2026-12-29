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

const baseApiOrderRow = {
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
  report_business_id: null,
  report_business_name: null,
  sale_total_usd: 89,
  discrepancy_usd: 0,
  has_pending_discrepancy: false,
  has_adjustments: false,
};

describe("casheaService (contratos api)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("consulta api.cashea_orders con filtros, orden estable, paginación completa y mapea origen de reporte", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          ...baseApiOrderRow,
          status: "collected",
          deposit_id: "dep-1",
          collected_at: "2026-11-26T15:00:00Z",
          report_business_id: "business-2",
          report_business_name: "Tienda B",
        },
      ]),
    );

    const orders = await casheaService.getOrders("business-1", {
      status: "collected",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/cashea_orders");
    expect(call.headers.get("accept-profile")).toBe("api");
    expect(call.url.searchParams.get("business_id")).toBe("eq.business-1");
    expect(call.url.searchParams.get("status")).toBe("eq.collected");
    expect(call.url.searchParams.getAll("sale_date")).toEqual(["gte.2026-11-01", "lte.2026-11-30"]);
    expect(call.url.searchParams.get("order")).toBe("sale_date.desc,created_at.desc,id.desc");
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      id: "order-1",
      financed_usd: 53.4,
      initial_coupon_usd: 4,
      receivable_usd: 57.4,
      deposit: {
        report_business_id: "business-2",
        report_business: { name: "Tienda B" },
      },
    });
  });

  it("cuenta estados en api.cashea_orders respetando los filtros de cada pestaña", async () => {
    request
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { "content-range": "0-0/3" } }))
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { "content-range": "0-0/5" } }))
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { "content-range": "0-0/2" } }))
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { "content-range": "0-0/10" } }));

    const counts = await casheaService.getOrderCounts("business-1", {
      pending: { status: "pending" },
      collected: { status: "collected", from: "2026-11-01" },
      voided: { status: "voided", from: "2026-11-01" },
      all: { status: null, from: "2026-11-01" },
    });

    expect(counts).toEqual({ pending: 3, collected: 5, voided: 2, all: 10 });
    expect(getCall(0).headers.get("accept-profile")).toBe("api");
    expect(getCall(0).url.pathname).toBe("/rest/v1/cashea_orders");
    expect(getCall(0).method).toBe("HEAD");
  });

  it("consulta api.get_cashea_order_detail y adapta depósito, ajustes y reversiones", async () => {
    const detailFields = { ...baseApiOrderRow };
    Reflect.deleteProperty(detailFields, "report_business_id");
    Reflect.deleteProperty(detailFields, "report_business_name");
    request.mockResolvedValueOnce(
      Response.json({
        ...detailFields,
        deposit: {
          report_business_id: "business-2",
          report_business: { name: "Tienda B" },
          original_net_usd: 51.2,
          expected_net_usd: 51.2,
          report_adjustments: null,
          adjustment_note: null,
          operator: { fullname: "Maria Admin" },
        },
        adjustments: [
          {
            id: "adj-1",
            created_at: "2026-11-25T16:00:00Z",
            created_by: "admin-1",
            operator: { fullname: "Maria Admin" },
            note: "Ajuste",
            previous_order_number: "6400680",
            new_order_number: "6400685",
            previous_invoice_number: "1001",
            new_invoice_number: "1001",
            previous_total_usd: 89,
            new_total_usd: 89,
            previous_paid_today_usd: 31.6,
            new_paid_today_usd: 31.6,
            previous_financed_usd: 53.4,
            new_financed_usd: 53.4,
            previous_coupon_usd: 10,
            new_coupon_usd: 10,
            previous_initial_coupon_usd: 4,
            new_initial_coupon_usd: 4,
          },
        ],
        deposit_reversals: [
          {
            deposit_id: "dep-old",
            collected_at: "2026-11-25T17:00:00Z",
            deposit: {
              reverted_at: "2026-11-25T18:00:00Z",
              revert_note: "Revisión",
              original_net_usd: null,
              expected_net_usd: 51.2,
              report_adjustments: null,
              adjustment_note: null,
              operator: { fullname: "Maria Admin" },
            },
          },
        ],
        void_operator: null,
      }),
    );

    const detail = await casheaService.getOrder("business-1", "order-1");

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/get_cashea_order_detail");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({ p_business_id: "business-1", p_order_id: "order-1" });
    expect(detail).toMatchObject({
      id: "order-1",
      receivable_usd: 57.4,
      deposit: {
        report_business_id: "business-2",
        report_business: { name: "Tienda B" },
        operator: { fullname: "Maria Admin" },
      },
      activity: {
        adjustments: [
          {
            id: "adj-1",
            note: "Ajuste",
            operator: { fullname: "Maria Admin" },
            previous_order_number: "6400680",
            new_order_number: "6400685",
          },
        ],
        depositReversals: [{ deposit_id: "dep-old" }],
      },
    });
  });

  it("consulta api.get_cashea_orders_for_cash_close en día abierto y con corte closedAt", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          ...baseApiOrderRow,
          sale_lines: [{ quantity: 1, total_usd: 89, total_ves: 7120 }],
        },
      ]),
    );

    const openDay = await casheaService.getOrdersForCashClose("business-1", "2026-11-25");
    const openCall = getCall(0);
    expect(openCall.url.pathname).toBe("/rest/v1/rpc/get_cashea_orders_for_cash_close");
    expect(openCall.headers.get("content-profile")).toBe("api");
    expect(openCall.body).toEqual({ p_business_id: "business-1", p_date: "2026-11-25" });
    expect(openDay[0].sale).toEqual({ transactions: [{ quantity: 1, total_usd: 89, total_ves: 7120 }] });

    const closedAt = "2026-11-25T22:30:00+00:00";
    request.mockResolvedValueOnce(Response.json([]));
    await casheaService.getOrdersForCashClose("business-1", "2026-11-25", closedAt);
    expect(getCall(1).body).toEqual({
      p_business_id: "business-1",
      p_date: "2026-11-25",
      p_closed_at: closedAt,
    });
  });

  it("consulta resumen por cobrar y estado de cobro desde el esquema api", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        orders_count: 1,
        total_usd: 89,
        paid_today_usd: 31.6,
        financed_usd: 53.4,
        initial_coupon_usd: 4,
        receivable_usd: 57.4,
        service_fee_usd: 3.56,
        iva_usd: 0.57,
        islr_usd: 0.07,
        advance_discount_usd: 2.14,
        expected_net_usd: 51.2,
        oldest_sale_date: "2026-11-25",
      }),
    );

    const summary = await casheaService.getReceivableSummary("business-1", { from: "2026-11-01", to: "2026-11-30" });
    expect(getCall(0).url.pathname).toBe("/rest/v1/rpc/get_cashea_receivable_summary");
    expect(getCall(0).headers.get("content-profile")).toBe("api");
    expect(summary.receivable_usd).toBe(57.4);

    request.mockResolvedValueOnce(Response.json([{ sale_date: "2026-11-25", orders_count: 2, collected_count: 1 }]));
    const statuses = await casheaService.getCollectionStatus("business-1", { from: "2026-11-01", to: "2026-11-30" });
    expect(getCall(1).url.pathname).toBe("/rest/v1/rpc/get_cashea_collection_status");
    expect(getCall(1).headers.get("content-profile")).toBe("api");
    expect(statuses).toEqual([{ sale_date: "2026-11-25", orders_count: 2, collected_count: 1 }]);
  });

  it("lee y actualiza tasas de Cashea mediante los contratos api y propaga rechazos de acceso", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        business_id: "business-1",
        service_fee_pct: 4,
        advance_fee_pct: 4,
        iva_pct: 16,
        islr_pct: 2,
        updated_by: null,
        updated_at: null,
      }),
    );

    const settings = await casheaService.getSettings("business-1");
    expect(getCall(0).url.pathname).toBe("/rest/v1/rpc/get_cashea_settings");
    expect(getCall(0).headers.get("content-profile")).toBe("api");
    expect(settings).toEqual({ serviceFeePct: 4, advanceFeePct: 4, ivaPct: 16, islrPct: 2 });

    request.mockResolvedValueOnce(
      Response.json({
        business_id: "business-1",
        service_fee_pct: 5,
        advance_fee_pct: 3,
        iva_pct: 12,
        islr_pct: 1,
        updated_by: "admin-1",
        updated_at: "2026-11-26T10:00:00Z",
        recalculated_count: 0,
      }),
    );

    const recalculated = await casheaService.updateSettings("business-1", {
      serviceFeePct: 5,
      advanceFeePct: 3,
      ivaPct: 12,
      islrPct: 1,
      applyToPending: false,
    });
    expect(getCall(1).url.pathname).toBe("/rest/v1/rpc/update_cashea_settings");
    expect(getCall(1).headers.get("content-profile")).toBe("api");
    expect(recalculated).toBe(0);

    request.mockResolvedValueOnce(
      Response.json({ message: "Negocio inexistente, inactivo o no autorizado", code: "P0001" }, { status: 400 }),
    );
    await expect(casheaService.getSettings("business-other")).rejects.toThrow(
      "Negocio inexistente, inactivo o no autorizado",
    );
  });

  it("conserva la consulta de conciliación buscando números con y sin prefijo #", async () => {
    request.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([]));

    await casheaService.getOrdersForReconciliation("business-1", {
      orderNumbers: ["252095274", "#252241702"],
      from: "2026-11-23",
      to: "2026-11-29",
    });

    const lookupCall = [getCall(0), getCall(1)].find((call) => call.url.searchParams.has("order_number"));
    expect(lookupCall?.url.searchParams.get("order_number")).toBe("in.(252095274,#252095274,252241702,#252241702)");
  });

  it("pagina api.cashea_orders de forma completa cuando los resultados superan una página y rechaza filas incompletas", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      ...baseApiOrderRow,
      id: `order-${String(index).padStart(4, "0")}`,
      order_number: `ORD-${index}`,
    }));
    const secondPage = [{ ...baseApiOrderRow, id: "order-1000", order_number: "ORD-1000" }];
    request.mockResolvedValueOnce(Response.json(firstPage)).mockResolvedValueOnce(Response.json(secondPage));

    const all = await casheaService.getOrders("business-1", { status: "pending" });
    expect(all).toHaveLength(1001);
    expect(getCall(0).url.searchParams.get("offset")).toBe("0");
    expect(getCall(0).url.searchParams.get("limit")).toBe("1000");
    expect(getCall(1).url.searchParams.get("offset")).toBe("1000");
    expect(getCall(1).url.searchParams.get("limit")).toBe("1000");

    request.mockResolvedValueOnce(Response.json([{ ...baseApiOrderRow, receivable_usd: null }]));
    await expect(casheaService.getOrders("business-1", { status: "pending" })).rejects.toThrow(
      "Respuesta inválida de orden Cashea",
    );
  });

  it("envía los ajustes al registro atómico con el neto revisado y la observación", async () => {
    request.mockResolvedValueOnce(Response.json([]));

    await casheaService.registerDepositsAcrossBusinesses({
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

    expect(getCall(0).url.pathname).toBe("/rest/v1/rpc/register_adjusted_cashea_deposits");
    expect(getCall(0).body).toEqual({
      p_report_business_id: "b",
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
      p_note: "Excepción",
    });
  });

  it("asocia una orden mediante api.attach_cashea_order con clave de reintento y expone la discrepancia pendiente", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        ...baseApiOrderRow,
        id: "order-attached-1",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
        coupon_usd: 0,
        initial_coupon_usd: 0,
        receivable_usd: 54,
        attached_at: "2026-11-25T16:10:00Z",
        sale_total_usd: 89,
        discrepancy_usd: 1,
        has_pending_discrepancy: true,
      }),
    );

    const receipt = await casheaService.attachOrder("business-1", {
      requestId: "req-attach-1",
      saleId: "sale-1",
      order: {
        order_number: "153-DISC",
        invoice_number: "FAC-153",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/attach_cashea_order");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-attach-1",
      p_sale_id: "sale-1",
      p_cashea: {
        order_number: "153-DISC",
        invoice_number: "FAC-153",
        total_usd: 90,
        paid_today_usd: 36,
        financed_usd: 54,
      },
    });
    expect(receipt).toMatchObject({
      id: "order-attached-1",
      sale_total_usd: 89,
      total_usd: 90,
      discrepancy_usd: 1,
      has_pending_discrepancy: true,
    });

    request.mockResolvedValueOnce(
      Response.json(
        { message: "Solo el Administrador puede asociar una Orden Cashea a una venta de otro día", code: "P0001" },
        { status: 400 },
      ),
    );
    await expect(
      casheaService.attachOrder("business-1", {
        requestId: "req-attach-2",
        saleId: "sale-past",
        order: {
          order_number: "153-PAST",
          invoice_number: "FAC-154",
          total_usd: 89,
          paid_today_usd: 35,
          financed_usd: 54,
        },
      }),
    ).rejects.toThrow("Solo el Administrador puede asociar una Orden Cashea a una venta de otro día");
  });

  it("consulta el total facturado de la venta desde api.sales incluyendo el recargo comercial", async () => {
    request.mockResolvedValueOnce(Response.json({ total_usd: 90 }));

    const total = await casheaService.getSaleTotalUsd("business-1", "sale-surcharge");

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/sales");
    expect(call.headers.get("accept-profile")).toBe("api");
    expect(call.url.searchParams.get("business_id")).toBe("eq.business-1");
    expect(call.url.searchParams.get("sale_id")).toBe("eq.sale-surcharge");
    expect(total).toBe(90);
  });

  it("ajusta una orden pendiente mediante api.adjust_cashea_order con clave de reintento y auditoría", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        ...baseApiOrderRow,
        order_number: "6400686",
        invoice_number: "1002",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
        coupon_usd: 0,
        initial_coupon_usd: 0,
        receivable_usd: 54,
        sale_total_usd: 90,
        discrepancy_usd: -1,
        has_pending_discrepancy: true,
        adjustment: {
          id: "adj-154",
          created_at: "2026-11-26T10:00:00Z",
          created_by: "admin-1",
          operator: { fullname: "Maria Admin" },
          note: "Corrección de transcripción",
          previous_order_number: "6400685",
          new_order_number: "6400686",
          previous_invoice_number: "1001",
          new_invoice_number: "1002",
          previous_total_usd: 90,
          new_total_usd: 89,
          previous_paid_today_usd: 36,
          new_paid_today_usd: 35,
          previous_financed_usd: 54,
          new_financed_usd: 54,
          previous_coupon_usd: 0,
          new_coupon_usd: 0,
          previous_initial_coupon_usd: 0,
          new_initial_coupon_usd: 0,
        },
      }),
    );

    const receipt = await casheaService.adjustOrder("business-1", {
      requestId: "req-adj-1",
      orderId: "order-1",
      order: {
        order_number: "6400686",
        invoice_number: "1002",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
      },
      note: "Corrección de transcripción",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/adjust_cashea_order");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-adj-1",
      p_order_id: "order-1",
      p_cashea: {
        order_number: "6400686",
        invoice_number: "1002",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
      },
      p_note: "Corrección de transcripción",
    });
    expect(receipt).toMatchObject({
      id: "order-1",
      order_number: "6400686",
      sale_total_usd: 90,
      discrepancy_usd: -1,
      has_pending_discrepancy: true,
      adjustment: {
        id: "adj-154",
        operator: { fullname: "Maria Admin" },
        previous_order_number: "6400685",
        new_order_number: "6400686",
      },
    });
  });

  it("anula una orden mediante api.void_cashea_order con clave de reintento e informa elegibilidad para reasociar", async () => {
    request.mockResolvedValueOnce(
      Response.json({
        id: "order-1",
        business_id: "business-1",
        sale_id: "sale-1",
        sale_date: "2026-11-25",
        order_number: "6400685",
        invoice_number: "1001",
        total_usd: 89,
        paid_today_usd: 35,
        financed_usd: 54,
        coupon_usd: 0,
        initial_coupon_usd: 0,
        receivable_usd: 54,
        status: "voided",
        voided_at: "2026-11-26T11:00:00Z",
        voided_by: "admin-1",
        void_reason: "registration_error",
        void_note: "Asociación errónea",
        void_exchange_rate: null,
        can_reattach: true,
      }),
    );

    const receipt = await casheaService.voidOrder("business-1", {
      requestId: "req-void-1",
      orderId: "order-1",
      reason: "registration_error",
      note: "Asociación errónea",
    });

    const call = getCall(0);
    expect(call.url.pathname).toBe("/rest/v1/rpc/void_cashea_order");
    expect(call.headers.get("content-profile")).toBe("api");
    expect(call.body).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-void-1",
      p_order_id: "order-1",
      p_reason: "registration_error",
      p_note: "Asociación errónea",
    });
    expect(receipt).toMatchObject({
      id: "order-1",
      status: "voided",
      void_reason: "registration_error",
      void_exchange_rate: null,
      can_reattach: true,
    });
  });
});
