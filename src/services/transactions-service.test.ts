import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transactionsService } from "./transactions-service";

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

describe("transactionsService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("consulta api.sales para el día en curso de America/Caracas y adapta ventas completas, legadas y vínculos", async () => {
    vi.useFakeTimers();
    // 2026-12-07 02:30 UTC corresponde al 2026-12-06 22:30 en America/Caracas (UTC-4).
    vi.setSystemTime(new Date("2026-12-07T02:30:00Z"));

    request.mockResolvedValueOnce(
      Response.json([
        {
          id: "sale:sale-1",
          business_id: "business-1",
          sale_id: "sale-1",
          source_kind: "sale",
          user_id: "user-1",
          seller_fullname: "Carlos",
          date: "2026-12-06",
          time: "14:00:00",
          created_at: "2026-12-06T18:00:00Z",
          exchange_rate: 90,
          line_count: 2,
          quantity: 3,
          total_usd: 65,
          total_ves: 5_850,
          products_total_usd: 65,
          products_total_ves: 5_850,
          surcharge_usd: 0,
          surcharge_ves: 0,
          lines: [
            {
              id: "line-1",
              product_id: "prod-1",
              product_code: "OLD-01",
              product_description: "Modelo histórico",
              is_current_product_reference: false,
              quantity: 2,
              price_usd: 20,
              price_ves: 1_800,
              total_usd: 40,
              total_ves: 3_600,
            },
            {
              id: "line-2",
              product_id: "prod-1",
              product_code: "OLD-01",
              product_description: "Modelo histórico",
              is_current_product_reference: false,
              quantity: 1,
              price_usd: 25,
              price_ves: 2_250,
              total_usd: 25,
              total_ves: 2_250,
            },
          ],
          cashea_order_id: "ord-1",
          cashea_order_number: "6400701",
          cashea_order_status: "pending",
          cashea_order_void_reason: null,
          replacement_return_id: "ret-repl",
          replacement_return_date: "2026-12-06",
          origin_return_id: "ret-orig",
          origin_return_date: "2026-12-06",
        },
        {
          id: "legacy:tx-legacy",
          business_id: "business-1",
          sale_id: null,
          source_kind: "legacy",
          user_id: "user-1",
          seller_fullname: "Carlos",
          date: "2026-12-06",
          time: "13:00:00",
          created_at: "2026-12-06T17:00:00Z",
          exchange_rate: 90,
          line_count: 1,
          quantity: 1,
          total_usd: 18,
          total_ves: 1_620,
          products_total_usd: 18,
          products_total_ves: 1_620,
          surcharge_usd: 0,
          surcharge_ves: 0,
          lines: [
            {
              id: "tx-legacy",
              product_id: "prod-legacy",
              product_code: "CUR-09",
              product_description: "Modelo actual",
              is_current_product_reference: true,
              quantity: 1,
              price_usd: 18,
              price_ves: 1_620,
              total_usd: 18,
              total_ves: 1_620,
            },
          ],
          cashea_order_id: null,
          cashea_order_number: null,
          cashea_order_status: null,
          cashea_order_void_reason: null,
          replacement_return_id: null,
          replacement_return_date: null,
          origin_return_id: null,
          origin_return_date: null,
        },
      ]),
    );

    const sales = await transactionsService.getAll("business-1");

    const [input, init] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/sales");
    expect(new Headers(init?.headers).get("Accept-Profile")).toBe("api");
    expect(url.searchParams.get("business_id")).toBe("eq.business-1");
    expect(url.searchParams.get("date")).toBe("eq.2026-12-06");
    expect(url.searchParams.get("order")).toBe("date.desc,created_at.desc,id.desc");

    expect(sales).toHaveLength(2);
    expect(sales[0]).toMatchObject({
      id: "sale:sale-1",
      sale_id: "sale-1",
      source_kind: "sale",
      seller_fullname: "Carlos",
      quantity: 3,
      total_usd: 65,
      cashea_order: { id: "ord-1", order_number: "6400701", status: "pending", void_reason: null },
      linked_return: { id: "ret-repl", date: "2026-12-06", kind: "replacement" },
    });
    expect(sales[0].lines[0].products).toEqual({ code: "OLD-01", description: "Modelo histórico" });
    expect(sales[1]).toMatchObject({
      id: "legacy:tx-legacy",
      sale_id: null,
      source_kind: "legacy",
      cashea_order: null,
      linked_return: null,
    });
    expect(sales[1].lines[0].products).toEqual({
      code: "CUR-09",
      description: "Modelo actual",
      currentReference: true,
    });
  });

  it("filtra api.sales por saleId sin aplicar filtro de fecha", async () => {
    request.mockResolvedValueOnce(Response.json([]));

    await transactionsService.getAll("business-1", {
      from: "2026-12-01",
      to: "2026-12-05",
      saleId: "sale-42",
    });

    const [input] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.searchParams.get("business_id")).toBe("eq.business-1");
    expect(url.searchParams.get("sale_id")).toBe("eq.sale-42");
    expect(url.searchParams.get("date")).toBeNull();
  });

  it("consulta api.sale_lines conservando datos históricos y referencia actual", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          id: "line-hist",
          product_id: "prod-1",
          quantity: 2,
          price_usd: 20,
          product_code: "HIST-01",
          product_description: "Histórico",
          is_current_product_reference: false,
        },
        {
          id: "line-ref",
          product_id: "prod-2",
          quantity: 1,
          price_usd: 15,
          product_code: "REF-02",
          product_description: "Referencia",
          is_current_product_reference: true,
        },
      ]),
    );

    const lines = await transactionsService.getSaleLines("business-1", "sale-1", new AbortController().signal);

    const [input, init] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/sale_lines");
    expect(new Headers(init?.headers).get("Accept-Profile")).toBe("api");
    expect(url.searchParams.get("business_id")).toBe("eq.business-1");
    expect(url.searchParams.get("sale_id")).toBe("eq.sale-1");
    expect(url.searchParams.get("order")).toBe("line_number.asc.nullslast,created_at.asc,id.asc");

    expect(lines).toEqual([
      {
        id: "line-hist",
        product_id: "prod-1",
        quantity: 2,
        price_usd: 20,
        products: { code: "HIST-01", description: "Histórico" },
      },
      {
        id: "line-ref",
        product_id: "prod-2",
        quantity: 1,
        price_usd: 15,
        products: { code: "REF-02", description: "Referencia", currentReference: true },
      },
    ]);
  });

  it("invoca api.get_sales_summary con el rango normalizado y mapea las métricas", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          sales_count: 12,
          total_usd: 500,
          total_ves: 45_000,
          total_returns_usd: 54.5,
          total_returns_ves: 4_905,
          cashea_receivable_usd: 150,
          cashea_receivable_ves: 13_500,
          cashea_voided_return_usd: 50,
          cashea_voided_return_ves: 4_500,
          net_usd: 345.5,
          net_ves: 31_095,
        },
      ]),
    );

    await expect(
      transactionsService.getSummary("business-1", { from: "2026-12-05", to: "2026-12-01" }),
    ).resolves.toEqual({
      salesCount: 12,
      totalUsd: 500,
      totalVes: 45_000,
      returnsCreditUsd: 54.5,
      returnsCreditVes: 4_905,
      casheaReceivableUsd: 150,
      casheaReceivableVes: 13_500,
      casheaVoidedReturnUsd: 50,
      casheaVoidedReturnVes: 4_500,
      netUsd: 345.5,
      netVes: 31_095,
    });

    const [input, init] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/rpc/get_sales_summary");
    expect(new Headers(init?.headers).get("Content-Profile")).toBe("api");
    expect(JSON.parse(String(init?.body))).toEqual({
      p_business_id: "business-1",
      p_from: "2026-12-01",
      p_to: "2026-12-05",
    });
  });

  it("rechaza filas malformadas o sin renglones provenientes de las vistas api", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          id: "sale:bad",
          business_id: "business-1",
          sale_id: "bad",
          source_kind: "sale",
          user_id: "user-1",
          seller_fullname: "Carlos",
          date: "2026-12-06",
          time: "14:00:00",
          created_at: "2026-12-06T18:00:00Z",
          exchange_rate: 90,
          line_count: 0,
          quantity: 0,
          total_usd: 0,
          total_ves: 0,
          products_total_usd: 0,
          products_total_ves: 0,
          surcharge_usd: 0,
          surcharge_ves: 0,
          lines: [],
          cashea_order_id: null,
          cashea_order_number: null,
          cashea_order_status: null,
          cashea_order_void_reason: null,
          replacement_return_id: null,
          replacement_return_date: null,
          origin_return_id: null,
          origin_return_date: null,
        },
      ]),
    );

    await expect(transactionsService.getAll("business-1")).rejects.toThrow("Respuesta inválida de venta");
  });

  it("confirma una Venta ordinaria con recargo mediante api.confirm_sale y devuelve el comprobante histórico", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          sale_id: "sale-90",
          business_id: "business-1",
          user_id: "user-1",
          date: "2026-12-26",
          time: "10:15:00",
          created_at: "2026-12-26T14:15:00Z",
          exchange_rate: 91.2345,
          products_total_usd: 89,
          products_total_ves: 8119.88,
          surcharge_usd: 1,
          surcharge_ves: 91.23,
          total_usd: 90,
          total_ves: 8211.11,
          lines: [
            {
              id: "tx-1",
              line_number: 1,
              product_id: "prod-1",
              product_code: "BOTA-50",
              product_description: "Bota cuero",
              quantity: 1,
              price_usd: 50,
              price_ves: 4561.73,
              total_usd: 50,
              total_ves: 4561.73,
            },
            {
              id: "tx-2",
              line_number: 2,
              product_id: "prod-2",
              product_code: "SAND-39",
              product_description: "Sandalia clásica",
              quantity: 1,
              price_usd: 39,
              price_ves: 3558.15,
              total_usd: 39,
              total_ves: 3558.15,
            },
          ],
        },
      ]),
    );

    const receipt = await transactionsService.confirmSale("business-1", {
      requestId: "req-147",
      lines: [
        { product_id: "prod-1", quantity: 1, price_usd: 50 },
        { product_id: "prod-2", quantity: 1, price_usd: 39 },
      ],
      exchangeRate: 91.2345,
      surchargeUsd: 1,
    });

    const [input, init] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/rpc/confirm_sale");
    expect(new Headers(init?.headers).get("Content-Profile")).toBe("api");
    expect(JSON.parse(String(init?.body))).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-147",
      p_lines: [
        { product_id: "prod-1", quantity: 1, price_usd: 50 },
        { product_id: "prod-2", quantity: 1, price_usd: 39 },
      ],
      p_exchange_rate: 91.2345,
      p_surcharge_usd: 1,
    });

    expect(receipt).toMatchObject({
      sale_id: "sale-90",
      products_total_usd: 89,
      products_total_ves: 8119.88,
      surcharge_usd: 1,
      surcharge_ves: 91.23,
      total_usd: 90,
      total_ves: 8211.11,
    });
    expect(receipt.lines).toHaveLength(2);
    expect(receipt.lines[0].product_code).toBe("BOTA-50");
  });

  it("confirma una Venta Cashea atómica mediante api.confirm_cashea_sale y adapta el comprobante con desglose en Bs.", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          sale_id: "sale-cashea-152",
          business_id: "business-1",
          user_id: "user-1",
          date: "2026-12-27",
          time: "11:30:00",
          created_at: "2026-12-27T15:30:00Z",
          exchange_rate: 91.2345,
          products_total_usd: 49.2,
          products_total_ves: 4488.74,
          surcharge_usd: 0,
          surcharge_ves: 0,
          total_usd: 49.2,
          total_ves: 4488.74,
          lines: [
            {
              id: "tx-1",
              line_number: 1,
              product_id: "prod-1",
              product_code: "PREC-1640",
              product_description: "Calzado precisión",
              quantity: 3,
              price_usd: 16.4,
              price_ves: 1496.25,
              total_usd: 49.2,
              total_ves: 4488.74,
            },
          ],
          cashea_order: {
            id: "ord-152",
            order_number: "6400999",
            invoice_number: "551-000999",
            status: "pending",
            total_usd: 49.2,
            paid_today_usd: 19.68,
            paid_today_ves: 1795.49,
            financed_usd: 29.52,
            coupon_usd: 0,
            initial_coupon_usd: 0,
            receivable_usd: 29.52,
            receivable_ves: 2693.25,
            expected_net_usd: 26.07,
            exchange_rate: 91.2345,
            is_squared: true,
          },
        },
      ]),
    );

    const receipt = await transactionsService.confirmCasheaSale("business-1", {
      requestId: "req-152",
      lines: [{ product_id: "prod-1", quantity: 3, price_usd: 16.4 }],
      exchangeRate: 91.2345,
      surchargeUsd: 0,
      cashea: {
        order_number: "6400999",
        invoice_number: "551-000999",
        total_usd: 49.2,
        paid_today_usd: 19.68,
        financed_usd: 29.52,
      },
    });

    const [input, init] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.pathname).toBe("/rest/v1/rpc/confirm_cashea_sale");
    expect(new Headers(init?.headers).get("Content-Profile")).toBe("api");
    expect(JSON.parse(String(init?.body))).toEqual({
      p_business_id: "business-1",
      p_request_id: "req-152",
      p_lines: [{ product_id: "prod-1", quantity: 3, price_usd: 16.4 }],
      p_exchange_rate: 91.2345,
      p_cashea: {
        order_number: "6400999",
        invoice_number: "551-000999",
        total_usd: 49.2,
        paid_today_usd: 19.68,
        financed_usd: 29.52,
      },
      p_surcharge_usd: 0,
    });

    expect(receipt).toMatchObject({
      sale_id: "sale-cashea-152",
      total_usd: 49.2,
      total_ves: 4488.74,
      cashea_order: {
        id: "ord-152",
        order_number: "6400999",
        paid_today_usd: 19.68,
        paid_today_ves: 1795.49,
        receivable_usd: 29.52,
        receivable_ves: 2693.25,
        is_squared: true,
      },
    });
  });

  it("conserva los importes de Venta y Orden Cashea y expone discrepancia pendiente solo cuando difieren", async () => {
    request.mockResolvedValueOnce(
      Response.json([
        {
          id: "sale:sale-disc",
          business_id: "business-1",
          sale_id: "sale-disc",
          source_kind: "sale",
          user_id: "user-1",
          seller_fullname: "Carlos",
          date: "2026-12-06",
          time: "14:00:00",
          created_at: "2026-12-06T18:00:00Z",
          exchange_rate: 40,
          line_count: 1,
          quantity: 1,
          total_usd: 89,
          total_ves: 3_560,
          products_total_usd: 89,
          products_total_ves: 3_560,
          surcharge_usd: 0,
          surcharge_ves: 0,
          lines: [
            {
              id: "line-disc",
              product_id: "prod-1",
              product_code: "FC-89",
              product_description: "Par 89",
              is_current_product_reference: false,
              quantity: 1,
              price_usd: 89,
              price_ves: 3_560,
              total_usd: 89,
              total_ves: 3_560,
            },
          ],
          cashea_order_id: "ord-disc",
          cashea_order_number: "153-DISC",
          cashea_order_status: "pending",
          cashea_order_void_reason: null,
          cashea_order_total_usd: 90,
          cashea_order_discrepancy_usd: 1,
          has_cashea_discrepancy: true,
          replacement_return_id: null,
          replacement_return_date: null,
          origin_return_id: null,
          origin_return_date: null,
        },
        {
          id: "sale:sale-match",
          business_id: "business-1",
          sale_id: "sale-match",
          source_kind: "sale",
          user_id: "user-1",
          seller_fullname: "Carlos",
          date: "2026-12-06",
          time: "15:00:00",
          created_at: "2026-12-06T19:00:00Z",
          exchange_rate: 40,
          line_count: 1,
          quantity: 1,
          total_usd: 89,
          total_ves: 3_560,
          products_total_usd: 89,
          products_total_ves: 3_560,
          surcharge_usd: 0,
          surcharge_ves: 0,
          lines: [
            {
              id: "line-match",
              product_id: "prod-1",
              product_code: "FC-89",
              product_description: "Par 89",
              is_current_product_reference: false,
              quantity: 1,
              price_usd: 89,
              price_ves: 3_560,
              total_usd: 89,
              total_ves: 3_560,
            },
          ],
          cashea_order_id: "ord-match",
          cashea_order_number: "153-MATCH",
          cashea_order_status: "pending",
          cashea_order_void_reason: null,
          cashea_order_total_usd: 89,
          cashea_order_discrepancy_usd: 0,
          has_cashea_discrepancy: false,
          replacement_return_id: null,
          replacement_return_date: null,
          origin_return_id: null,
          origin_return_date: null,
        },
      ]),
    );

    const sales = await transactionsService.getAll("business-1", { from: "2026-12-06", to: "2026-12-06" });
    expect(sales[0].total_usd).toBe(89);
    expect(sales[0].surcharge_usd).toBe(0);
    expect(sales[0].cashea_order).toEqual({
      id: "ord-disc",
      order_number: "153-DISC",
      status: "pending",
      void_reason: null,
      total_usd: 90,
      discrepancy_usd: 1,
      has_pending_discrepancy: true,
    });
    expect(sales[1].cashea_order).toEqual({
      id: "ord-match",
      order_number: "153-MATCH",
      status: "pending",
      void_reason: null,
      total_usd: 89,
      discrepancy_usd: 0,
    });
  });
});
