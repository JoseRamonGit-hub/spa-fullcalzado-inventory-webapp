import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { productKeys } from "@/features/inventory";
import { returnKeys } from "@/features/returns";
import { transactionKeys } from "@/features/transactions";
import { ServiceError } from "@/lib/errors";
import { productsService } from "@/services/products-service";
import { InModal } from "./index";

function renderEntry() {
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
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <InModal isOpen onOpenChange={onOpenChange} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return { client, onOpenChange, catalog };
}

const enter = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));

it("conserva la edición del catálogo al corregir otro renglón y reintenta la misma Entrada", async () => {
  const { client, onOpenChange } = renderEntry();
  const history = productKeys.history("a", "a-1", null);
  const affected = [history, productKeys.list("a"), transactionKeys.business("a"), returnKeys.business("a")];
  for (const key of affected) client.setQueryData(key, []);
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
  enter("Buscar por código o descripción…", "NK-39");
  fireEvent.click(await screen.findByText("Bota"));
  expect(screen.getByDisplayValue("Bota")).toBeDisabled();
  await click("Editar datos del producto");
  expect(screen.getByDisplayValue("Bota")).toBeEnabled();
  enter("Zapato deportivo negro T42", "Bota actualizada");
  enter("0.00", "52");
  enter("0", "2");
  await click("Agregar item al lote");
  await screen.findByRole("button", { name: "Eliminar NK-39" });
  enter("Buscar por código o descripción…", "X2");
  enter("Zapato deportivo negro T42", "Sandalia");
  enter("0.00", "12");
  enter("0", "1");
  await click("Agregar item al lote");
  await click(/Cargar 2 productos/);
  expect(screen.getByRole("cell", { name: /Bota actualizada/ })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "$52.00" })).toBeInTheDocument();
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
  expect(client.getQueryState(history)?.isInvalidated).toBe(false);
  expect(onOpenChange).not.toHaveBeenCalled();
  await click("Cargar producto");
  expect(await screen.findByText(/entry-1/)).toBeInTheDocument();
  expect(screen.getByText("Bota actualizada")).toBeInTheDocument();
  expect(screen.getByText("$52.00")).toBeInTheDocument();
  expect(screen.getByText("2")).toBeInTheDocument();
  for (const key of affected) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  await click("Listo");
  expect(onOpenChange).toHaveBeenCalledWith(false);
  const [[rejected], [corrected], [retry]] = confirm.mock.calls;
  expect(corrected.lines).toEqual([
    { product_id: "a-1", quantity: 2, catalog_edit: { description: "Bota actualizada", price_usd: 52 } },
  ]);
  expect(corrected.requestId).not.toBe(rejected.requestId);
  expect(retry).toEqual(corrected);
});

it("descarta la edición al bloquear y solo envía el campo modificado aunque el catálogo se actualice", async () => {
  const { client, catalog } = renderEntry();
  const confirm = vi.spyOn(productsService, "confirmEntry").mockRejectedValue(new Error("offline"));
  enter("Buscar por código o descripción…", "NK-39");
  fireEvent.click(await screen.findByText("Bota"));
  await click("Editar datos del producto");
  enter("Zapato deportivo negro T42", "Descartar");
  await click("Bloquear datos del producto");
  expect(screen.getByDisplayValue("Bota")).toBeDisabled();
  await click("Editar datos del producto");
  enter("0.00", "0");
  enter("0", "2");
  const refreshed = [{ ...catalog[0], description: "Bota de cuero" }];
  vi.mocked(productsService.getEntryProducts).mockResolvedValue(refreshed);
  act(() => {
    client.setQueryData(productKeys.entry("a"), refreshed);
  });
  await screen.findByText("Bota de cuero");
  await click("Agregar item al lote");
  await click(/Cargar 1 producto/);
  expect(screen.getByRole("cell", { name: /Bota de cuero/ })).toBeInTheDocument();
  const { user } = useAuthStore.getState();
  if (!user) throw new Error("Falta el usuario de la sesión");
  act(() => useAuthStore.setState({ user: { ...user, permissions: ["operations.use"] } }));
  expect(screen.getByRole("button", { name: "Cargar producto" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(/permiso/);
  act(() => useAuthStore.setState({ user }));
  await click("Cargar producto");
  await screen.findByRole("alert");
  expect(confirm.mock.calls[0][0].lines).toEqual([{ product_id: "a-1", quantity: 2, catalog_edit: { price_usd: 0 } }]);
});

it("revisa el catálogo al confirmar sin desbloquear y solo pide sumar unidades", async () => {
  const { catalog } = renderEntry();
  const confirm = vi.spyOn(productsService, "confirmEntry").mockRejectedValue(new Error("offline"));
  enter("Buscar por código o descripción…", "NK-39");
  fireEvent.click(await screen.findByText("Bota"));
  enter("0", "2");
  await click("Agregar item al lote");
  await screen.findByRole("button", { name: "Eliminar NK-39" });
  vi.mocked(productsService.getEntryProducts).mockResolvedValue([
    { ...catalog[0], description: "Bota de lluvia", price_usd: 35 },
  ]);
  await click(/Cargar 1 producto/);
  expect(await screen.findByRole("cell", { name: /Bota de lluvia/ })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "$35.00" })).toBeInTheDocument();
  await click("Cargar producto");
  await screen.findByRole("alert");
  expect(confirm.mock.calls[0][0].lines).toStrictEqual([{ product_id: "a-1", quantity: 2 }]);
});
