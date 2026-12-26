import { act, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { SaleRecord } from "@/types";
import { columns, type TransactionsTableMeta } from "./columns";
import { getSaleReturnOrigin, toSaleTableRows } from "./sales-display";
import { makeSaleFixture } from "./sale-test-fixtures";

vi.unmock("@tanstack/react-router");

const activeOrderId = "10000000-0000-4000-8000-000000000001";
const voidedOrderId = "10000000-0000-4000-8000-000000000002";

async function renderRows(data: SaleRecord[], pageSize = 20, meta?: TransactionsTableMeta) {
  const sales = toSaleTableRows(data);
  const root = createRootRoute();
  const app = createRoute({ getParentRoute: () => root, id: "_app" });
  const transactions = createRoute({
    getParentRoute: () => app,
    path: "/transactions",
    component: () => (
      <DataTable
        columns={columns}
        data={sales}
        getRowId={(row) => row.id}
        getSubRows={(row) => row.lines}
        pageSize={pageSize}
        meta={meta}
        scrollAreaLabel="Ventas"
      />
    ),
  });
  const cashea = createRoute({
    getParentRoute: () => app,
    path: "/receivables/cashea",
    component: () => null,
  });
  const initialPath = "/transactions?date=2026-11-12";
  const history = createMemoryHistory({ initialEntries: [initialPath] });
  const router = createRouter({ routeTree: root.addChildren([app.addChildren([transactions, cashea])]), history });
  await router.load();

  await act(async () => {
    render(
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>,
    );
  });
  const rows = screen.getAllByRole("row").slice(1);
  return { rows };
}

describe("columnas de Ventas", () => {
  it("pagina por venta con empates de fecha y despliega renglones con precio histórico y un solo enlace Cashea", async () => {
    const { rows } = await renderRows(
      [
        makeSaleFixture({
          id: "sale:sale-1",
          sale_id: "sale-1",
          line_count: 3,
          quantity: 3,
          total_usd: 150,
          total_ves: 13_500,
          cashea_order: { id: activeOrderId, order_number: "6400685", status: "pending", void_reason: null },
          lines: [
            {
              id: "line-1",
              product_id: "product-1",
              quantity: 1,
              price_usd: 50,
              price_ves: 4_500,
              total_usd: 50,
              total_ves: 4_500,
              products: { code: "FC-01", description: "Producto 1" },
            },
            {
              id: "line-1-repeat",
              product_id: "product-1",
              quantity: 1,
              price_usd: 50,
              price_ves: 4_500,
              total_usd: 50,
              total_ves: 4_500,
              products: { code: "FC-01", description: "Producto 1" },
            },
            {
              id: "line-2",
              product_id: "product-2",
              quantity: 1,
              price_usd: 50,
              price_ves: 4_500,
              total_usd: 50,
              total_ves: 4_500,
              products: { code: "FC-02", description: "P2" },
            },
          ],
        }),
        makeSaleFixture({
          id: "legacy:legacy-1",
          sale_id: null,
          source_kind: "legacy",
          lines: [
            {
              id: "legacy-1",
              product_id: "product-1",
              quantity: 1,
              price_usd: 20,
              price_ves: 1_800,
              total_usd: 20,
              total_ves: 1_800,
              products: { code: "CUR-01", description: "Actual", currentReference: true },
            },
          ],
          total_usd: 20,
          total_ves: 1_800,
        }),
        makeSaleFixture({
          id: "legacy:legacy-2",
          sale_id: null,
          source_kind: "legacy",
          lines: [
            {
              id: "legacy-2",
              product_id: "product-1",
              quantity: 1,
              price_usd: 20,
              price_ves: 1_800,
              total_usd: 20,
              total_ves: 1_800,
              products: { code: "CUR-01", description: "Actual", currentReference: true },
            },
          ],
          total_usd: 20,
          total_ves: 1_800,
        }),
      ],
      1,
    );

    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByRole("link", { name: "Ver orden Cashea 6400685" })).toHaveAttribute(
      "href",
      `/receivables/cashea?orderId=${activeOrderId}&onlyOrder=true`,
    );
    const total = within(rows[0]).getByText("$150.00");
    fireEvent.click(total);
    expect(screen.getByText("FC-02")).toBeInTheDocument();
    fireEvent.click(within(rows[0]).getByText("Cajero"));
    expect(within(rows[0]).getByText("3 unidades")).toBeInTheDocument();
    expect(within(rows[0]).getByText("3")).toBeInTheDocument();
    expect(screen.queryByText("FC-01")).not.toBeInTheDocument();
    expect(screen.queryByText("FC-02")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver 3 unidades" }));
    const productRow = screen.getByRole("row", { name: /FC-01/ });
    expect(within(productRow).getByText("2")).toBeInTheDocument();
    expect(within(productRow).getByText("$50.00 c/u")).toBeInTheDocument();
    expect(within(productRow).getByText("$100.00")).toBeInTheDocument();
    expect(screen.getByText("FC-02")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Ver orden Cashea 6400685" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Ocultar 3 unidades" })).toHaveAttribute("aria-expanded", "true");
    expect(within(rows[0]).queryByText("3 unidades")).not.toBeInTheDocument();
    fireEvent.click(total);
    expect(within(rows[0]).getByText("3 unidades")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver 3 unidades" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(screen.queryByText("FC-02")).not.toBeInTheDocument();
    expect(screen.getByText("Catálogo actual · Actual")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Página siguiente" })).toBeEnabled();
  });

  it("no marca las Ventas sin Orden Cashea relevante ni las entregas heredadas", async () => {
    const { rows } = await renderRows([
      makeSaleFixture({ id: "sale:sale-1", sale_id: "sale-1", cashea_order: null }),
      makeSaleFixture({ id: "legacy:line-3", sale_id: null, source_kind: "legacy", cashea_order: null }),
    ]);

    for (const row of rows) {
      expect(within(row).queryByRole("link", { name: /Cashea/ })).not.toBeInTheDocument();
    }
  });

  it("muestra Cashea anulada por devolución y enlaces bidireccionales a devoluciones vinculadas", async () => {
    const { rows } = await renderRows([
      makeSaleFixture({
        id: "sale:sale-origin",
        sale_id: "sale-origin",
        cashea_order: { id: voidedOrderId, order_number: "6400701", status: "voided", void_reason: "customer_return" },
        linked_return: { id: "return-1", date: "2026-11-12", kind: "origin" },
        lines: [
          {
            id: "line-origin",
            product_id: "product-1",
            quantity: 1,
            price_usd: 50,
            price_ves: 4_500,
            total_usd: 50,
            total_ves: 4_500,
            products: { code: "FC-ORIG", description: "Original" },
          },
        ],
      }),
      makeSaleFixture({
        id: "sale:sale-replacement",
        sale_id: "sale-replacement",
        cashea_order: { id: activeOrderId, order_number: "6400702", status: "pending", void_reason: null },
        linked_return: { id: "return-1", date: "2026-11-12", kind: "replacement" },
        lines: [
          {
            id: "line-replacement",
            product_id: "product-2",
            quantity: 1,
            price_usd: 50,
            price_ves: 4_500,
            total_usd: 50,
            total_ves: 4_500,
            products: { code: "FC-REPL", description: "Reemplazo" },
          },
        ],
      }),
    ]);

    expect(
      within(rows[0]).getByRole("link", { name: "Ver orden Cashea 6400701 (Anulada por devolución)" }),
    ).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Ver devolución registrada" })).toBeInTheDocument();

    expect(within(rows[1]).getByRole("link", { name: "Ver orden Cashea 6400702" })).toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: "Ver devolución de reemplazo" })).toBeInTheDocument();
  });

  it("distingue datos actuales de referencia en una Venta multi-renglón colapsada del mismo código", async () => {
    const { rows } = await renderRows([
      makeSaleFixture({
        id: "sale:sale-ref-collapsed",
        sale_id: "sale-ref-collapsed",
        line_count: 2,
        quantity: 2,
        total_usd: 45,
        total_ves: 4_050,
        lines: [
          {
            id: "lr-1",
            product_id: "product-1",
            quantity: 1,
            price_usd: 20,
            price_ves: 1_800,
            total_usd: 20,
            total_ves: 1_800,
            products: { code: "CUR-01", description: "Actual", currentReference: true },
          },
          {
            id: "lr-2",
            product_id: "product-1",
            quantity: 1,
            price_usd: 25,
            price_ves: 2_250,
            total_usd: 25,
            total_ves: 2_250,
            products: { code: "CUR-01", description: "Actual", currentReference: true },
          },
        ],
      }),
    ]);

    expect(within(rows[0]).getByText("CUR-01")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Catálogo actual · 2 unidades")).toBeInTheDocument();
  });

  it("muestra una Venta de $89 en productos y $1 de recargo como $90 facturados y desglosa el recargo comercial al expandir", async () => {
    const { rows } = await renderRows([
      makeSaleFixture({
        id: "sale:sale-surcharge",
        sale_id: "sale-surcharge",
        line_count: 1,
        quantity: 1,
        exchange_rate: 91.2345,
        products_total_usd: 89,
        products_total_ves: 8119.87,
        surcharge_usd: 1,
        surcharge_ves: 91.24,
        total_usd: 90,
        total_ves: 8211.11,
        lines: [
          {
            id: "line-89",
            product_id: "product-89",
            quantity: 1,
            price_usd: 89,
            price_ves: 8119.87,
            total_usd: 89,
            total_ves: 8119.87,
            products: { code: "HIST-89", description: "Bota histórica" },
          },
        ],
      }),
    ]);

    expect(within(rows[0]).getByText("HIST-89")).toBeInTheDocument();
    expect(within(rows[0]).getByText("+$1.00 recargo")).toBeInTheDocument();
    expect(within(rows[0]).getByText("$90.00")).toBeInTheDocument();
    expect(within(rows[0]).getByText("8.211,11 Bs.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ver Bota histórica" }));

    const productSubRow = screen.getByRole("row", { name: /Bota histórica/ });
    expect(within(productSubRow).getByText("$89.00")).toBeInTheDocument();
    expect(within(productSubRow).getByText("8.119,87 Bs.")).toBeInTheDocument();

    const surchargeSubRow = screen.getByRole("row", { name: /Recargo comercial/ });
    expect(within(surchargeSubRow).getByText("$1.00")).toBeInTheDocument();
    expect(within(surchargeSubRow).getByText("91,24 Bs.")).toBeInTheDocument();
  });

  it("permite iniciar una devolución vinculada desde Ventas ordinarias o heredadas pero excluye Órdenes Cashea pendientes o anuladas por devolución", async () => {
    const onStartReturn = vi.fn();
    const { rows } = await renderRows(
      [
        makeSaleFixture({ id: "sale:sale-ord", sale_id: "sale-ord", date: "2026-11-12", cashea_order: null }),
        makeSaleFixture({
          id: "legacy:tx-leg",
          sale_id: null,
          source_kind: "legacy",
          date: "2026-11-12",
          cashea_order: null,
          lines: [
            {
              id: "tx-leg",
              product_id: "product-1",
              quantity: 1,
              price_usd: 20,
              price_ves: 1_800,
              total_usd: 20,
              total_ves: 1_800,
              products: { code: "LEG-1", description: "Heredado" },
            },
          ],
        }),
        makeSaleFixture({
          id: "sale:sale-cashea",
          sale_id: "sale-cashea",
          date: "2026-11-12",
          cashea_order: { id: activeOrderId, order_number: "6400799", status: "pending", void_reason: null },
        }),
        makeSaleFixture({
          id: "sale:sale-cashea-voided",
          sale_id: "sale-cashea-voided",
          date: "2026-11-12",
          cashea_order: {
            id: voidedOrderId,
            order_number: "6400800",
            status: "voided",
            void_reason: "customer_return",
          },
        }),
      ],
      20,
      {
        canAttachCasheaOrder: () => false,
        onAttachCasheaOrder: vi.fn(),
        getReturnOrigin: getSaleReturnOrigin,
        onStartReturn,
      },
    );

    fireEvent.click(within(rows[0]).getByRole("button", { name: "Devolver o cambiar" }));
    expect(onStartReturn).toHaveBeenCalledWith({ kind: "sale", saleId: "sale-ord", date: "2026-11-12" });

    fireEvent.click(within(rows[1]).getByRole("button", { name: "Devolver o cambiar" }));
    expect(onStartReturn).toHaveBeenCalledWith({ kind: "legacy_sale", transactionId: "tx-leg", date: "2026-11-12" });

    expect(within(rows[2]).queryByRole("button", { name: "Devolver o cambiar" })).not.toBeInTheDocument();
    expect(within(rows[3]).queryByRole("button", { name: "Devolver o cambiar" })).not.toBeInTheDocument();
  });
});
