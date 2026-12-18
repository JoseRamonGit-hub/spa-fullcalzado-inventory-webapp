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
import type { TransactionWithRelations } from "@/types";
import { columns } from "./columns";
import { groupSaleRows } from "./sales-display";

vi.unmock("@tanstack/react-router");

const activeOrderId = "10000000-0000-4000-8000-000000000001";
const voidedOrderId = "10000000-0000-4000-8000-000000000002";

function makeTransaction(overrides: Partial<TransactionWithRelations>): TransactionWithRelations {
  return {
    id: "line-1",
    business_id: "business-1",
    sale_id: "sale-1",
    return_id: null,
    product_id: "product-1",
    quantity: 1,
    price_usd: 50,
    price_ves: 4_500,
    total_usd: 50,
    total_ves: 4_500,
    exchange_rate: 90,
    user_id: "user-1",
    date: "2026-11-12",
    time: "10:00:00",
    created_at: "2026-11-12T14:00:00Z",
    products: { code: "FC-01", description: "Producto 1" },
    users: { fullname: "Cajero" },
    sales: { cashea_orders: [] },
    ...overrides,
  };
}

async function renderRows(data: TransactionWithRelations[], pageSize = 20) {
  const sales = groupSaleRows(data);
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
  it("pagina por venta y permite desplegar sus renglones con un solo enlace Cashea", async () => {
    const sales = {
      cashea_orders: [{ id: activeOrderId, order_number: "6400685", status: "pending" as const, void_reason: null }],
    };
    const { rows } = await renderRows(
      [
        makeTransaction({ id: "line-1", sales }),
        makeTransaction({ id: "line-1-repeat", sales }),
        makeTransaction({ id: "legacy-1", sale_id: null, sales: null }),
        makeTransaction({
          id: "line-2",
          product_id: "product-2",
          products: { code: "FC-02", description: "P2" },
          sales,
        }),
        makeTransaction({ id: "legacy-2", sale_id: null, sales: null }),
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
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Página siguiente" })).toBeEnabled();
  });

  it("no marca las Ventas sin Orden Cashea vigente ni los Renglones sin Venta", async () => {
    const { rows } = await renderRows([
      makeTransaction({
        id: "line-1",
        sales: {
          cashea_orders: [
            { id: voidedOrderId, order_number: "6400600", status: "voided", void_reason: "registration_error" },
          ],
        },
      }),
      makeTransaction({ id: "line-2", sale_id: "sale-2", sales: { cashea_orders: [] } }),
      makeTransaction({ id: "line-3", sale_id: null, sales: null }),
    ]);

    for (const row of rows) {
      expect(within(row).queryByRole("link", { name: /Cashea/ })).not.toBeInTheDocument();
    }
  });

  it("muestra Cashea anulada por devolución y enlaces bidireccionales a devoluciones vinculadas", async () => {
    const { rows } = await renderRows([
      makeTransaction({
        id: "line-origin",
        sale_id: "sale-origin",
        products: { code: "FC-ORIG", description: "Original" },
        sales: {
          cashea_orders: [
            { id: voidedOrderId, order_number: "6400701", status: "voided", void_reason: "customer_return" },
          ],
          origin_returns: [{ id: "return-1", date: "2026-11-12" }],
        },
      }),
      makeTransaction({
        id: "line-replacement",
        sale_id: "sale-replacement",
        products: { code: "FC-REPL", description: "Reemplazo" },
        sales: {
          cashea_orders: [{ id: activeOrderId, order_number: "6400702", status: "pending", void_reason: null }],
          replacement_returns: [{ id: "return-1", date: "2026-11-12" }],
        },
      }),
    ]);

    expect(
      within(rows[0]).getByRole("link", { name: "Ver orden Cashea 6400701 (Anulada por devolución)" }),
    ).toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Ver devolución registrada" })).toBeInTheDocument();

    expect(within(rows[1]).getByRole("link", { name: "Ver orden Cashea 6400702" })).toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: "Ver devolución de reemplazo" })).toBeInTheDocument();
  });
});
