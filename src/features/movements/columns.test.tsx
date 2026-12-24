import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DataTable } from "@/components/ui/data-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import type { InventoryMovementWithRelations } from "@/types";
import { columns } from "./columns";

const receipt = {
  business_id: "a",
  entry_id: "entrada-mixta",
  author_name: "María Díaz",
  created_at: "2026-12-06T14:00:00Z",
  lines: [
    { movement_id: "m1", product_id: "p1", code: "B1", description: "Bota", quantity: 2, price_usd: 35 },
    { movement_id: "m2", product_id: "p2", code: "S1", description: "Sandalia", quantity: 3, price_usd: 18.5 },
  ],
};

function renderMovements() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAuthStore.getState().setAuth({
    id: "lector",
    email: "lector@example.com",
    fullname: "Empleado",
    role: "employee",
    is_active: true,
    created_at: null,
    updated_at: null,
    default_business_id: "a",
    businessIds: ["a"],
    permissions: ["operations.use"],
  });
  useBusinessStore.setState({ activeBusinessId: "a" });
  client.setQueryData(businessKeys.accessible("lector"), []);
  const data = receipt.lines.map(
    (line): InventoryMovementWithRelations => ({
      id: line.movement_id,
      business_id: "a",
      type: "entry",
      product_id: line.product_id,
      quantity: line.quantity,
      price_usd: line.price_usd,
      stock_before: 0,
      user_id: "autor",
      date: "2026-12-06",
      time: "10:00:00",
      created_at: receipt.created_at,
      adjustment_reason: null,
      code_before: null,
      code_after: null,
      description_after: null,
      price_usd_before: null,
      description_before: null,
      return_id: null,
      sale_id: null,
      products: { code: line.code + "-HOY", description: "Catálogo actual" },
      users: { fullname: receipt.author_name },
    }),
  );
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <DataTable columns={columns} data={data} getRowId={(row) => row.id} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

it("abre la misma Entrada histórica desde cada renglón y muestra los valores confirmados", async () => {
  vi.spyOn(inventoryMovementsService, "getEntry").mockImplementation(async (businessId, movementId) => {
    if (businessId !== "a" || !["m1", "m2"].includes(movementId)) throw new Error("Movimiento desconocido");
    return receipt;
  });
  renderMovements();
  for (const code of ["B1-HOY", "S1-HOY"]) {
    fireEvent.click(screen.getByRole("button", { name: `Ver entrada de ${code}` }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText(/entrada-mixta/)).toBeInTheDocument();
    expect(dialog.getByText(/María Díaz/)).toBeInTheDocument();
    expect(dialog.getByRole("row", { name: /B1 Bota 2 \$35\.00/ })).toBeInTheDocument();
    expect(dialog.getByRole("row", { name: /S1 Sandalia 3 \$18\.50/ })).toBeInTheDocument();
    expect(dialog.queryByText("Catálogo actual")).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Listo" }));
  }
});

it("muestra solo la recepción heredada elegida, distingue el catálogo actual y no inventa un precio", async () => {
  vi.spyOn(inventoryMovementsService, "getEntry").mockImplementation(async (_, movementId) =>
    movementId === "m2"
      ? {
          ...receipt,
          entry_id: null,
          lines: [{ ...receipt.lines[1], code: "S1-HOY", description: "Sandalia actualizada", price_usd: null }],
        }
      : receipt,
  );
  renderMovements();
  fireEvent.click(screen.getByRole("button", { name: "Ver entrada de S1-HOY" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Sandalia actualizada")).toBeInTheDocument();
  expect(dialog.getByText("Movimiento m2")).toBeInTheDocument();
  expect(dialog.getByText(/código y la descripción.*catálogo actual/i)).toBeInTheDocument();
  expect(dialog.getByRole("row", { name: /S1-HOY Sandalia actualizada 3 —/ })).toBeInTheDocument();
  expect(dialog.queryByText("Bota")).not.toBeInTheDocument();
  act(() => useBusinessStore.setState({ activeBusinessId: "b" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
