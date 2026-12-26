import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { productsService } from "@/services/products-service";
import { transactionsService } from "@/services/transactions-service";
import type { ConfirmedSaleReceipt } from "@/types";
import { OutModal } from "./index";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

const BUSINESS_ID = "10000000-0000-0000-0000-000000000001";

function renderOutModal(onOpenChange = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(businessKeys.accessible("operator"), []);

  const getCurrentRate = vi.spyOn(exchangeRatesService, "getCurrent").mockResolvedValue({
    id: "rate-145",
    business_id: BUSINESS_ID,
    rate: 91.2345,
    source: "manual",
    updated_by: "operator",
    updated_at: "2026-12-25T15:00:00Z",
  });
  vi.spyOn(productsService, "getAll").mockResolvedValue([
    {
      id: "prod-1640",
      business_id: BUSINESS_ID,
      code: "PREC-1640",
      description: "Calzado precisión",
      price_usd: 16.4,
      stock: 10,
      active: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      stagnantSince: null,
      stagnantDays: null,
    },
    {
      id: "prod-50",
      business_id: BUSINESS_ID,
      code: "BOTA-50",
      description: "Bota cuero",
      price_usd: 50,
      stock: 5,
      active: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      stagnantSince: null,
      stagnantDays: null,
    },
    {
      id: "prod-39",
      business_id: BUSINESS_ID,
      code: "SAND-39",
      description: "Sandalia clásica",
      price_usd: 39,
      stock: 4,
      active: false,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      stagnantSince: null,
      stagnantDays: null,
    },
  ]);

  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <OutModal isOpen onOpenChange={onOpenChange} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  return { getCurrentRate, onOpenChange };
}

async function addSaleLine(code: string, optionPattern: RegExp, quantity: string) {
  const searchInput = await screen.findByPlaceholderText("Buscar por código o descripción…");
  fireEvent.change(searchInput, { target: { value: code } });
  fireEvent.click(await screen.findByRole("option", { name: optionPattern }));
  fireEvent.change(screen.getByLabelText("Cantidad"), { target: { value: quantity } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
  await screen.findByPlaceholderText("Buscar por código o descripción…");
}

describe("OutModal preview and confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: {
        id: "operator",
        email: "employee@test.com",
        fullname: "Empleado",
        role: "employee",
        is_active: true,
        created_at: null,
        updated_at: null,
        default_business_id: BUSINESS_ID,
        businessIds: [BUSINESS_ID],
        permissions: ["operations.use"],
      },
    });
    useBusinessStore.setState({ userId: "operator", activeBusinessId: BUSINESS_ID });
  });

  it("previsualiza $49.20, 4.488,74 Bs. y tasa de cuatro decimales tanto juntos como en renglones separados", async () => {
    const { getCurrentRate } = renderOutModal();

    expect((await screen.findAllByText("91,2345 Bs.")).length).toBeGreaterThanOrEqual(1);

    await addSaleLine("PREC-1640", /Calzado precisión/, "3");
    expect((await screen.findAllByText("$49.20")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4.488,74 Bs.").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Eliminar PREC-1640" }));
    expect(screen.getByText("Sin productos")).toBeVisible();

    await addSaleLine("PREC-1640", /Calzado precisión/, "1");
    await addSaleLine("PREC-1640", /Calzado precisión/, "1");
    await addSaleLine("PREC-1640", /Calzado precisión/, "1");

    const linesTable = screen.getByRole("table");
    expect(within(linesTable).getAllByText("1.496,25 Bs.")).toHaveLength(2);
    expect(within(linesTable).getByText("1.496,24 Bs.")).toBeVisible();
    expect(screen.getAllByText("$49.20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4.488,74 Bs.").length).toBeGreaterThanOrEqual(1);
    expect(getCurrentRate).toHaveBeenCalledTimes(1);
  });

  it("previsualiza y confirma $89 en productos (incluyendo inactivo) + $1 de recargo = $90 y reintenta con el mismo requestId", async () => {
    const receipt: ConfirmedSaleReceipt = {
      sale_id: "sale-90",
      business_id: BUSINESS_ID,
      user_id: "operator",
      date: "2026-12-26",
      time: "10:00:00",
      created_at: "2026-12-26T14:00:00Z",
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
          product_id: "prod-50",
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
          product_id: "prod-39",
          product_code: "SAND-39",
          product_description: "Sandalia clásica",
          quantity: 1,
          price_usd: 39,
          price_ves: 3558.15,
          total_usd: 39,
          total_ves: 3558.15,
        },
      ],
    };

    const confirmSale = vi
      .spyOn(transactionsService, "confirmSale")
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce(receipt);

    const { onOpenChange } = renderOutModal();
    await screen.findByText("91,2345 Bs.");

    await addSaleLine("BOTA-50", /Bota cuero/, "1");
    await addSaleLine("SAND-39", /Sandalia clásica/, "1");

    const surchargeInput = screen.getByLabelText("Recargo USD");
    fireEvent.change(surchargeInput, { target: { value: "1" } });

    const summary = screen.getByRole("region", { name: "Resumen de cobro" });
    expect(within(summary).getByText("$89.00")).toBeVisible();
    expect(within(summary).getByText("$90.00")).toBeVisible();
    expect(within(summary).getByText("8.211,11 Bs.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Registrar venta/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Subtotal productos")).toBeVisible();
    expect(within(dialog).getByText("$89.00")).toBeVisible();
    expect(within(dialog).getByText("8.119,88 Bs.")).toBeVisible();
    expect(within(dialog).getByText("Recargo comercial")).toBeVisible();
    expect(within(dialog).getByText("$1.00")).toBeVisible();
    expect(within(dialog).getByText("91,23 Bs.")).toBeVisible();
    expect(within(dialog).getByText("$90.00")).toBeVisible();
    expect(within(dialog).getByText("8.211,11 Bs.")).toBeVisible();

    const confirmButton = within(dialog).getByRole("button", { name: "Registrar venta" });
    fireEvent.click(confirmButton);
    await waitFor(() => expect(confirmSale).toHaveBeenCalledTimes(1));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    fireEvent.click(confirmButton);
    await waitFor(() => expect(confirmSale).toHaveBeenCalledTimes(2));

    const [firstBiz, firstPayload] = confirmSale.mock.calls[0];
    const [secondBiz, secondPayload] = confirmSale.mock.calls[1];
    expect(firstBiz).toBe(BUSINESS_ID);
    expect(secondBiz).toBe(BUSINESS_ID);
    expect(secondPayload.requestId).toBe(firstPayload.requestId);
    expect(firstPayload).toMatchObject({
      exchangeRate: 91.2345,
      surchargeUsd: 1,
      lines: [
        { product_id: "prod-50", quantity: 1, price_usd: 50 },
        { product_id: "prod-39", quantity: 1, price_usd: 39 },
      ],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
