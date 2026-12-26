import { beforeEach, expect, it, vi } from "vitest";
import { casheaService } from "./cashea-service";
import { cashClosesService } from "./cash-closes-service";
import { inventoryMovementsService } from "./inventory-movements-service";
import { productsService } from "./products-service";
import { returnsService } from "./returns-service";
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

const rows = Array.from({ length: 3160 }, (_, index) => ({
  id: String(index),
  business_id: "estilos",
  sale_id: index % 2 === 0 ? `sale-${index}` : null,
  source_kind: index % 2 === 0 ? "sale" : "legacy",
  user_id: "user-1",
  seller_fullname: "Carlos",
  date: "2026-12-06",
  time: "14:00:00",
  created_at: "2026-12-06T18:00:00Z",
  exchange_rate: 90,
  line_count: 1,
  quantity: 1,
  price_usd: 1,
  price_ves: 90,
  product_id: String(index),
  product_code: index === 1016 ? "JORDAN" : String(index),
  product_description: "Producto",
  is_current_product_reference: false,
  lines: [
    {
      id: `line-${index}`,
      product_id: String(index),
      product_code: index === 1016 ? "JORDAN" : String(index),
      product_description: "Producto",
      is_current_product_reference: false,
      quantity: 1,
      price_usd: 1,
      price_ves: 90,
      total_usd: 1,
      total_ves: 90,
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
  return_items: [],
  transactions: [],
  code: index === 1016 ? "JORDAN" : String(index),
  total_usd: 1,
  total_ves: 90,
  products_total_usd: 1,
  products_total_ves: 90,
  surcharge_usd: 0,
  surcharge_ves: 0,
}));

beforeEach(() => {
  request.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.includes("/rpc/")) {
      expect(JSON.parse(String(init?.body)).p_business_id).toBe("estilos");
    } else {
      expect(url.searchParams.get("business_id")).toBe("eq.estilos");
    }
    const offset = Number(url.searchParams.get("offset"));
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
    return Response.json(rows.slice(offset, offset + limit));
  });
});

it.each([undefined, "low_stock", "stagnant"] as const)(
  "incluye códigos de páginas posteriores con filtro %s",
  async (status) => {
    const products = await productsService.getAll("estilos", undefined, status);
    expect(products).toHaveLength(rows.length);
    expect(products[1016].code).toBe("JORDAN");
    if (status) {
      const [, init] = request.mock.lastCall!;
      expect(new Headers(init?.headers).get("Content-Profile")).toBe("api");
      expect(JSON.parse(String(init?.body))).toEqual({ p_business_id: "estilos", p_alert_type: status });
    }
    const order = status ? "alert_rank.asc" : "created_at.desc,id.desc";
    expect(new URL(String(request.mock.lastCall?.[0])).searchParams.get("order")).toBe(order);
  },
);

it("carga el catálogo completo de Entrada con desempate estable y solo los campos del selector", async () => {
  const products = await productsService.getEntryProducts("estilos");
  expect(products).toHaveLength(rows.length);
  expect(products[1016].code).toBe("JORDAN");
  const [input, init] = request.mock.lastCall!;
  const url = new URL(String(input));
  expect(new Headers(init?.headers).get("Accept-Profile")).toBe("api");
  expect(url.searchParams.get("select")).toBe("id,code,description,price_usd,stock,active");
  expect(url.searchParams.get("order")).toBe("created_at.desc,id.desc");
});

it.each([
  ["movimientos", () => inventoryMovementsService.getAll("estilos")],
  [
    "historial del producto",
    () => inventoryMovementsService.getProductHistory("estilos", "producto", { showAll: true }),
  ],
  ["cierres", () => cashClosesService.getAll("estilos")],
  ["días sin cierre", () => cashClosesService.getUnclosedDays("estilos")],
  ["devoluciones sin filtro", () => returnsService.getAll("estilos")],
  ["devoluciones de la venta", () => returnsService.getByOriginSale("estilos", "venta")],
  ["cobros por día", () => casheaService.getCollectionStatus("estilos")],
  ["ventas completas", () => transactionsService.getAll("estilos", { from: "2026-12-06", to: "2026-12-06" })],
  ["renglones de la venta", () => transactionsService.getSaleLines("estilos", "venta", new AbortController().signal)],
] as const)("recupera todas las páginas de %s", async (_, load) => {
  expect(await load()).toHaveLength(rows.length);
});

it("pagina api.sales y api.sale_lines con perfil api y desempate determinista", async () => {
  const sales = await transactionsService.getAll("estilos", { from: "2026-12-06", to: "2026-12-06" });
  expect(sales).toHaveLength(rows.length);
  expect(sales[1016].lines[0].products.code).toBe("JORDAN");
  const [salesInput, salesInit] = request.mock.lastCall!;
  const salesUrl = new URL(String(salesInput));
  expect(new Headers(salesInit?.headers).get("Accept-Profile")).toBe("api");
  expect(salesUrl.pathname).toBe("/rest/v1/sales");
  expect(salesUrl.searchParams.get("order")).toBe("date.desc,created_at.desc,id.desc");

  const lines = await transactionsService.getSaleLines("estilos", "venta", new AbortController().signal);
  expect(lines).toHaveLength(rows.length);
  expect(lines[1016].products.code).toBe("JORDAN");
  const [linesInput, linesInit] = request.mock.lastCall!;
  const linesUrl = new URL(String(linesInput));
  expect(new Headers(linesInit?.headers).get("Accept-Profile")).toBe("api");
  expect(linesUrl.pathname).toBe("/rest/v1/sale_lines");
  expect(linesUrl.searchParams.get("order")).toBe("line_number.asc.nullslast,created_at.asc,id.asc");
});

it("suma todas las páginas desde api.sale_lines al calcular el total para asociar a Cashea", async () => {
  expect(await casheaService.getSaleTotalUsd("estilos", "venta")).toBe(rows.length);
  const [input, init] = request.mock.lastCall!;
  const url = new URL(String(input));
  expect(new Headers(init?.headers).get("Accept-Profile")).toBe("api");
  expect(url.pathname).toBe("/rest/v1/sale_lines");
});
