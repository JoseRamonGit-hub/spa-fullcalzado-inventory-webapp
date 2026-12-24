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
  product_id: String(index),
  return_items: [],
  transactions: [],
  code: index === 1016 ? "JORDAN" : String(index),
  total_usd: 1,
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

it.each([undefined, "low_stock"] as const)("incluye códigos de páginas posteriores con filtro %s", async (status) => {
  const products = await productsService.getAll("estilos", undefined, status);
  expect(products).toHaveLength(rows.length);
  expect(products[1016].code).toBe("JORDAN");
  const order = status ? "alert_rank.asc" : "created_at.desc,id.desc";
  expect(new URL(String(request.mock.lastCall?.[0])).searchParams.get("order")).toBe(order);
});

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

it("mantiene el producto vendido y distingue las referencias actuales sin datos históricos", async () => {
  const products = { code: "ACT", description: "Actual" };
  request.mockResolvedValueOnce(
    Response.json([
      { products, product_code: "ANT", product_description: "Original", price_usd: 15 },
      { products, product_code: null, product_description: null, price_usd: 12 },
    ]),
  );
  const lines = await transactionsService.getAll("estilos", { saleId: "venta" });
  expect(lines).toMatchObject([
    { products: { code: "ANT", description: "Original" }, price_usd: 15 },
    { products: { ...products, currentReference: true }, price_usd: 12 },
  ]);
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
  ["renglones de la venta", () => transactionsService.getSaleLines("estilos", "venta", new AbortController().signal)],
] as const)("recupera todas las páginas de %s", async (_, load) => {
  expect(await load()).toHaveLength(rows.length);
});

it("suma todas las páginas al calcular el total para asociar a Cashea", async () => {
  expect(await casheaService.getSaleTotalUsd("estilos", "venta")).toBe(rows.length);
});
