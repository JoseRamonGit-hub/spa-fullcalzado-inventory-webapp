import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { ServiceError } from "@/lib/errors";
import { productsService } from "@/services/products-service";
import { InModal } from "./index";

it("identifica el renglón rechazado, conserva el lote y permite corregirlo y reintentar", async () => {
  const client = new QueryClient();
  useAuthStore.setState({
    user: {
      id: "operator",
      email: "employee@test.com",
      fullname: "Empleado",
      role: "admin",
      is_active: true,
      created_at: null,
      updated_at: null,
      default_business_id: "a",
      businessIds: ["a"],
      permissions: ["operations.use", "products.manage"],
    },
  });
  useBusinessStore.setState({ activeBusinessId: "a" });
  client.setQueryData(businessKeys.accessible("operator"), []);
  const catalog = [{ id: "a-1", code: "NK-39", description: "Bota", price_usd: 48, stock: 0, active: true }];
  vi.spyOn(productsService, "getEntryProducts")
    .mockResolvedValueOnce(catalog)
    .mockResolvedValue([
      ...catalog,
      { id: "a-2", code: "X2", description: "Sandalia registrada", price_usd: 12, stock: 1, active: true },
    ]);
  const message = "Renglón 2: El código X2 ya existe.";
  const confirm = vi
    .spyOn(productsService, "confirmEntry")
    .mockRejectedValueOnce(new ServiceError(message, "P0001"))
    .mockRejectedValueOnce(new Error("network error"))
    .mockResolvedValue({
      entry_id: "entry-1",
      user_id: "operator",
      business_id: "a",
      created_at: "2026-12-23T20:00:00Z",
      lines: [
        {
          movement_id: "m1",
          product_id: "a-1",
          code: "NK-39",
          description: "Bota actualizada",
          quantity: 2,
          price_usd: 52,
        },
      ],
    });
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <InModal isOpen onOpenChange={onOpenChange} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  const enter = (placeholder: string, value: string) =>
    fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
  const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
  enter("Buscar por código o descripción…", "NK-39");
  fireEvent.click(await screen.findByText("Bota"));
  await click("Editar datos del producto");
  enter("Zapato deportivo negro T42", "Cambio de vista previa");
  enter("0.00", "75");
  enter("0", "2");
  await click("Agregar item al lote");
  await screen.findByRole("button", { name: "Eliminar NK-39" });
  enter("Buscar por código o descripción…", "X2");
  enter("Zapato deportivo negro T42", "Sandalia");
  enter("0.00", "12");
  enter("0", "1");
  await click("Agregar item al lote");
  await click(/Cargar 2 productos/);
  expect(screen.getByText(/Los cambios de la vista previa/)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "$48.00" })).toBeInTheDocument();
  await click("Cargar productos");
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  await click("Cancelar");
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  await click("Eliminar X2");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  enter("Buscar por código o descripción…", "X2");
  expect(await screen.findByText("Sandalia registrada")).toBeInTheDocument();
  enter("Buscar por código o descripción…", "");
  await click(/Cargar 1 producto/);
  await click("Cargar producto");
  expect(await screen.findByRole("alert")).toHaveTextContent(/reintenta/i);
  expect(onOpenChange).not.toHaveBeenCalled();
  await click("Cargar producto");
  expect(await screen.findByText("Bota actualizada")).toBeInTheDocument();
  expect(screen.getByText("$52.00")).toBeInTheDocument();
  expect(screen.getByText("2")).toBeInTheDocument();
  expect(screen.getByText(/entry-1/)).toBeInTheDocument();
  await click("Listo");
  expect(onOpenChange).toHaveBeenCalledWith(false);
  const [[rejected], [corrected], [retry]] = confirm.mock.calls;
  expect(corrected.lines).toEqual([{ product_id: "a-1", quantity: 2 }]);
  expect(corrected.requestId).not.toBe(rejected.requestId);
  expect(retry).toEqual(corrected);
});
