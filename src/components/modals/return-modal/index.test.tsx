import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { cashCloseKeys } from "@/features/cash-closes";
import { casheaKeys } from "@/features/cashea";
import { dashboardKeys } from "@/features/dashboard";
import { productKeys } from "@/features/inventory";
import { movementKeys } from "@/features/movements";
import { returnKeys } from "@/features/returns";
import { transactionKeys } from "@/features/transactions";
import { ServiceError } from "@/lib/errors";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { productsService } from "@/services/products-service";
import { returnsService } from "@/services/returns-service";
import type { InventoryProduct, OrdinaryExchangeReceipt, StandaloneRefundReceipt } from "@/types";
import { ReturnModal } from "./index";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

const BUSINESS_A = "business-a";
const BUSINESS_B = "business-b";

function makeProduct(overrides: Partial<InventoryProduct> = {}): InventoryProduct {
  return {
    id: "prod-active",
    business_id: BUSINESS_A,
    code: "NK-39",
    description: "Zapato deportivo",
    stock: 2,
    price_usd: 16.4,
    active: true,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    stagnantSince: null,
    stagnantDays: null,
    ...overrides,
  };
}

function makeReceipt(): StandaloneRefundReceipt {
  return {
    return_id: "ret-148",
    business_id: BUSINESS_A,
    user_id: "admin-1",
    type: "refund",
    credit_usd: 74.2,
    credit_ves: 6769.6,
    difference_usd: -74.2,
    difference_ves: -6769.6,
    exchange_rate: 91.2345,
    date: "2026-12-26",
    time: "10:00:00",
    created_at: "2026-12-26T14:00:00Z",
    notes: "Sin factura",
    origin_sale_id: null,
    origin_cashea_order_id: null,
    replacement_sale_id: null,
    returned_items: [],
  };
}

function makeExchangeReceipt(overrides: Partial<OrdinaryExchangeReceipt> = {}): OrdinaryExchangeReceipt {
  return {
    ...makeReceipt(),
    return_id: "ret-149",
    type: "exchange",
    credit_usd: 49.2,
    credit_ves: 4488.74,
    new_purchase_usd: 60,
    new_purchase_ves: 5474.07,
    difference_usd: 10.8,
    difference_ves: 985.33,
    notes: "Cambio de talla",
    exchange_items: [],
    ...overrides,
  };
}

function renderReturnModal(
  permissions: ("operations.use" | "returns.refund")[] = ["operations.use", "returns.refund"],
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  useAuthStore.setState({
    user: {
      id: "admin-1",
      email: "maria@tienda.com",
      fullname: "María Admin",
      role: permissions.includes("returns.refund") ? "admin" : "employee",
      is_active: true,
      created_at: null,
      updated_at: null,
      default_business_id: BUSINESS_A,
      businessIds: [BUSINESS_A, BUSINESS_B],
      permissions,
    },
  });
  useBusinessStore.setState({ activeBusinessId: BUSINESS_A });

  const products = [
    makeProduct(),
    makeProduct({
      id: "prod-inactive",
      code: "INA-41",
      description: "Botín descontinuado",
      stock: 0,
      price_usd: 25,
      active: false,
    }),
    makeProduct({
      id: "prod-exchange",
      code: "AD-40",
      description: "Zapato de reemplazo",
      stock: 4,
      price_usd: 60,
      active: true,
    }),
    makeProduct({
      id: "prod-inactive-stock",
      code: "INA-42",
      description: "Botín inactivo en liquidación",
      stock: 2,
      price_usd: 60,
      active: false,
    }),
    makeProduct({
      id: "prod-exact",
      code: "EX-49",
      description: "Zapato cambio exacto",
      stock: 3,
      price_usd: 49.2,
      active: true,
    }),
  ];

  const getAllProductsSpy = vi.spyOn(productsService, "getAll").mockResolvedValue(products);
  vi.spyOn(exchangeRatesService, "getCurrent").mockResolvedValue({
    id: "rate-1",
    business_id: BUSINESS_A,
    rate: 91.2345,
    source: "manual",
    updated_by: "admin-1",
    updated_at: "2026-12-26T12:00:00Z",
  });
  client.setQueryData(businessKeys.accessible("admin-1"), []);

  const onOpenChange = vi.fn();
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ReturnModal isOpen onOpenChange={onOpenChange} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  return { client, onOpenChange, getAllProductsSpy, unmount };
}

async function selectAndAddProduct(code: string, optionText: string, quantity: string) {
  const searchInput = await screen.findByPlaceholderText("Buscar por código o descripción…");
  await waitFor(() => expect(searchInput).toBeEnabled());
  fireEvent.change(searchInput, { target: { value: code } });
  fireEvent.click(await screen.findByText(optionText));
  const qtyInput = screen.getByLabelText(/Cantidad/i);
  await waitFor(() => expect(qtyInput).toBeEnabled());
  fireEvent.change(qtyInput, { target: { value: quantity } });
  const addButton = screen.getByRole("button", { name: "Agregar producto" });
  await waitFor(() => expect(addButton).toBeEnabled());
  fireEvent.click(addButton);
  await screen.findByRole("button", { name: `Eliminar ${code}` });
}

describe("ReturnModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("muestra Valor de lo devuelto y Tienda devuelve consistentes en USD y Bs, reintenta con el mismo requestId e invalida los 8 módulos del negocio correcto", async () => {
    const { client, onOpenChange, getAllProductsSpy } = renderReturnModal();
    const affectedKeys = [
      productKeys.detail(BUSINESS_A, "prod-active"),
      productKeys.history(BUSINESS_A, "prod-active", null),
      movementKeys.business(BUSINESS_A),
      transactionKeys.business(BUSINESS_A),
      returnKeys.business(BUSINESS_A),
      casheaKeys.business(BUSINESS_A),
      cashCloseKeys.summary(BUSINESS_A),
      cashCloseKeys.unclosed(BUSINESS_A),
      dashboardKeys.business(BUSINESS_A),
    ];
    const foreignKeys = [
      productKeys.list(BUSINESS_B),
      returnKeys.business(BUSINESS_B),
      dashboardKeys.business(BUSINESS_B),
    ];
    for (const key of [...affectedKeys, ...foreignKeys]) client.setQueryData(key, []);

    const confirmSpy = vi
      .spyOn(returnsService, "confirmStandaloneRefund")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(makeReceipt());

    await selectAndAddProduct("NK-39", "Zapato deportivo", "3");
    await selectAndAddProduct("INA-41", "Botín descontinuado", "1");

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(footer).queryByText("Nueva compra")).not.toBeInTheDocument();
    expect(within(footer).getByText("Tienda devuelve")).toBeInTheDocument();
    expect(within(footer).getAllByText("$74.20")).toHaveLength(2);
    expect(within(footer).getAllByText(/6\.769,60/)).toHaveLength(2);

    fireEvent.change(screen.getByLabelText("Motivo de la devolución"), { target: { value: "Sin factura" } });
    fireEvent.click(within(footer).getByRole("button", { name: /Registrar devolución/i }));

    const confirmDialog = await screen.findByRole("alertdialog");
    expect(within(confirmDialog).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(confirmDialog).queryByText("Nueva compra")).not.toBeInTheDocument();
    expect(within(confirmDialog).getByText("Tienda devuelve")).toBeInTheDocument();
    expect(within(confirmDialog).getAllByText("$74.20")).toHaveLength(2);
    expect(within(confirmDialog).getAllByText(/6\.769,60/)).toHaveLength(2);

    const confirmButton = within(confirmDialog).getByRole("button", { name: "Registrar devolución" });
    fireEvent.click(confirmButton);
    expect(await within(confirmDialog).findByRole("alert")).toHaveTextContent(/No se pudo registrar la devolución/);
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(confirmButton);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    const [[firstBusiness, firstPayload], [retryBusiness, retryPayload]] = confirmSpy.mock.calls;
    expect(firstBusiness).toBe(BUSINESS_A);
    expect(retryBusiness).toBe(BUSINESS_A);
    expect(retryPayload).toEqual(firstPayload);
    expect(firstPayload).toEqual({
      requestId: expect.any(String),
      returnedItems: [
        { product_id: "prod-active", quantity: 3, price_usd: 16.4 },
        { product_id: "prod-inactive", quantity: 1, price_usd: 25 },
      ],
      exchangeRate: 91.2345,
      notes: "Sin factura",
    });

    await waitFor(() => expect(getAllProductsSpy).toHaveBeenCalledTimes(2));
    for (const key of affectedKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    for (const key of foreignKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });

  it("permite a un empleado confirmar un cambio con diferencia positiva entregando un producto inactivo disponible, sin recargo, con reintento idempotente e invalidación de métricas", async () => {
    const { client, onOpenChange, getAllProductsSpy } = renderReturnModal(["operations.use"]);
    const affectedKeys = [
      productKeys.detail(BUSINESS_A, "prod-inactive-stock"),
      productKeys.history(BUSINESS_A, "prod-inactive-stock", null),
      movementKeys.business(BUSINESS_A),
      transactionKeys.business(BUSINESS_A),
      returnKeys.business(BUSINESS_A),
      casheaKeys.business(BUSINESS_A),
      cashCloseKeys.summary(BUSINESS_A),
      cashCloseKeys.unclosed(BUSINESS_A),
      dashboardKeys.business(BUSINESS_A),
    ];
    const foreignKeys = [
      productKeys.list(BUSINESS_B),
      returnKeys.business(BUSINESS_B),
      dashboardKeys.business(BUSINESS_B),
    ];
    const savedCashClosesKey = cashCloseKeys.lists(BUSINESS_A);
    for (const key of [...affectedKeys, ...foreignKeys, savedCashClosesKey]) client.setQueryData(key, []);

    const confirmExchangeSpy = vi
      .spyOn(returnsService, "confirmExchange")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(makeExchangeReceipt());

    await selectAndAddProduct("NK-39", "Zapato deportivo", "3");
    fireEvent.keyDown(window, { key: "c", altKey: true });

    // El producto inactivo sin stock no aparece en Salida, pero el inactivo con stock sí.
    const searchInput = await screen.findByPlaceholderText("Buscar por código o descripción…");
    await waitFor(() => expect(searchInput).toBeEnabled());
    fireEvent.change(searchInput, { target: { value: "INA-41" } });
    expect(screen.queryByText("Botín descontinuado")).not.toBeInTheDocument();

    await selectAndAddProduct("INA-42", "Botín inactivo en liquidación", "1");

    expect(screen.queryByLabelText(/recargo/i)).not.toBeInTheDocument();

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(footer).getByText("$49.20")).toBeInTheDocument();
    expect(within(footer).getByText(/4\.488,74/)).toBeInTheDocument();
    expect(within(footer).getByText("Nueva compra")).toBeInTheDocument();
    expect(within(footer).getByText("$60.00")).toBeInTheDocument();
    expect(within(footer).getByText(/5\.474,07/)).toBeInTheDocument();
    expect(within(footer).getByText("Cliente paga")).toBeInTheDocument();
    expect(within(footer).getByText("$10.80")).toBeInTheDocument();
    expect(within(footer).getByText(/985,33/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Motivo de la devolución"), { target: { value: "Cambio de talla" } });
    fireEvent.click(within(footer).getByRole("button", { name: /Registrar cambio/i }));

    const confirmDialog = await screen.findByRole("alertdialog");
    expect(within(confirmDialog).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(confirmDialog).getByText("Nueva compra")).toBeInTheDocument();
    expect(within(confirmDialog).getByText("Cliente paga")).toBeInTheDocument();
    expect(within(confirmDialog).getByText("$10.80")).toBeInTheDocument();

    const confirmButton = within(confirmDialog).getByRole("button", { name: "Registrar cambio" });
    fireEvent.click(confirmButton);
    expect(await within(confirmDialog).findByRole("alert")).toHaveTextContent(/No se pudo registrar el cambio/);
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(confirmButton);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));

    expect(confirmExchangeSpy).toHaveBeenCalledTimes(2);
    const [[firstBusiness, firstPayload], [retryBusiness, retryPayload]] = confirmExchangeSpy.mock.calls;
    expect(firstBusiness).toBe(BUSINESS_A);
    expect(retryBusiness).toBe(BUSINESS_A);
    expect(retryPayload).toEqual(firstPayload);
    expect(firstPayload).toEqual({
      requestId: expect.any(String),
      returnedItems: [{ product_id: "prod-active", quantity: 3, price_usd: 16.4 }],
      exchangeItems: [{ product_id: "prod-inactive-stock", quantity: 1, price_usd: 60 }],
      exchangeRate: 91.2345,
      notes: "Cambio de talla",
    });

    await waitFor(() => expect(getAllProductsSpy).toHaveBeenCalledTimes(2));
    for (const key of affectedKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(client.getQueryState(savedCashClosesKey)?.isInvalidated).toBe(false);
    for (const key of foreignKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });

  it("permite a un empleado confirmar un cambio exacto con diferencia cero", async () => {
    const { onOpenChange } = renderReturnModal(["operations.use"]);
    const confirmExchangeSpy = vi.spyOn(returnsService, "confirmExchange").mockResolvedValueOnce(
      makeExchangeReceipt({
        new_purchase_usd: 49.2,
        new_purchase_ves: 4488.74,
        difference_usd: 0,
        difference_ves: 0,
      }),
    );

    await selectAndAddProduct("NK-39", "Zapato deportivo", "3");
    fireEvent.keyDown(window, { key: "c", altKey: true });
    await selectAndAddProduct("EX-49", "Zapato cambio exacto", "1");

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("Cambio exacto")).toBeInTheDocument();
    expect(within(footer).getByText("$0.00")).toBeInTheDocument();
    expect(within(footer).getByText(/0,00/)).toBeInTheDocument();

    fireEvent.click(within(footer).getByRole("button", { name: /Registrar cambio/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    expect(within(confirmDialog).getByText("Cambio exacto")).toBeInTheDocument();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Registrar cambio" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(confirmExchangeSpy).toHaveBeenCalledTimes(1);
  });

  it("bloquea el cambio con saldo a favor sin returns.refund y lo permite con permiso de reembolso", async () => {
    const { unmount } = renderReturnModal(["operations.use"]);

    await selectAndAddProduct("AD-40", "Zapato de reemplazo", "1");
    fireEvent.keyDown(window, { key: "c", altKey: true });
    await selectAndAddProduct("EX-49", "Zapato cambio exacto", "1");

    const employeeFooter = screen.getByRole("contentinfo");
    expect(within(employeeFooter).getByText("Valor de lo devuelto")).toBeInTheDocument();
    expect(within(employeeFooter).getByText("Nueva compra")).toBeInTheDocument();
    expect(within(employeeFooter).getByText("Tienda devuelve")).toBeInTheDocument();
    expect(within(employeeFooter).getByText("$10.80")).toBeInTheDocument();
    expect(within(employeeFooter).getByRole("button", { name: /Registrar cambio/i })).toBeDisabled();

    unmount();

    const { onOpenChange } = renderReturnModal(["operations.use", "returns.refund"]);
    const confirmExchangeSpy = vi.spyOn(returnsService, "confirmExchange").mockResolvedValueOnce(
      makeExchangeReceipt({
        credit_usd: 60,
        credit_ves: 5474.07,
        new_purchase_usd: 49.2,
        new_purchase_ves: 4488.74,
        difference_usd: -10.8,
        difference_ves: -985.33,
      }),
    );

    await selectAndAddProduct("AD-40", "Zapato de reemplazo", "1");
    fireEvent.keyDown(window, { key: "c", altKey: true });
    await selectAndAddProduct("EX-49", "Zapato cambio exacto", "1");

    const adminFooter = screen.getByRole("contentinfo");
    fireEvent.click(within(adminFooter).getByRole("button", { name: /Registrar cambio/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    expect(within(confirmDialog).getByText("Tienda devuelve")).toBeInTheDocument();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Registrar cambio" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(confirmExchangeSpy).toHaveBeenCalledTimes(1);
  });

  it("conserva el borrador y muestra la regla de negocio del servidor si falta stock al confirmar un cambio", async () => {
    const { onOpenChange } = renderReturnModal(["operations.use"]);
    vi.spyOn(returnsService, "confirmExchange").mockRejectedValueOnce(
      new ServiceError("Existencia insuficiente para el producto AD-40", "P0001"),
    );

    await selectAndAddProduct("NK-39", "Zapato deportivo", "1");
    fireEvent.keyDown(window, { key: "c", altKey: true });
    await selectAndAddProduct("AD-40", "Zapato de reemplazo", "1");

    fireEvent.click(within(screen.getByRole("contentinfo")).getByRole("button", { name: /Registrar cambio/i }));
    const confirmDialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Registrar cambio" }));

    expect(await within(confirmDialog).findByRole("alert")).toHaveTextContent(
      "Existencia insuficiente para el producto AD-40",
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("bloquea el reembolso independiente sin permiso returns.refund", async () => {
    renderReturnModal(["operations.use"]);

    await selectAndAddProduct("NK-39", "Zapato deportivo", "1");

    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("button", { name: /Registrar devolución/i })).toBeDisabled();
  });

  it("muestra el mensaje de regla de negocio del servidor cuando rechaza un renglón inválido", async () => {
    renderReturnModal();
    vi.spyOn(returnsService, "confirmStandaloneRefund").mockRejectedValueOnce(
      new ServiceError("Renglón 1: El precio unitario debe ser mayor a 0.", "P0001"),
    );

    await selectAndAddProduct("NK-39", "Zapato deportivo", "1");
    const footer = screen.getByRole("contentinfo");
    fireEvent.click(within(footer).getByRole("button", { name: /Registrar devolución/i }));

    const confirmDialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Registrar devolución" }));

    expect(await within(confirmDialog).findByRole("alert")).toHaveTextContent(
      "Renglón 1: El precio unitario debe ser mayor a 0.",
    );
  });
});
