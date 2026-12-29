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
import { transactionsService } from "@/services/transactions-service";
import type { ConfirmedCasheaSaleReceipt, ConfirmedSaleReceipt } from "@/types";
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

  return { client, getCurrentRate, onOpenChange };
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

  it("registra una Venta Cashea por ingreso manual (3 x $16.40 a 91.2345), previsualiza Inicial y Por cobrar, reintenta tras fallo con el mismo requestId e invalida los 8 módulos", async () => {
    const casheaReceipt: ConfirmedCasheaSaleReceipt = {
      sale_id: "sale-cashea-4920",
      business_id: BUSINESS_ID,
      user_id: "operator",
      date: "2026-12-27",
      time: "11:00:00",
      created_at: "2026-12-27T15:00:00Z",
      exchange_rate: 91.2345,
      products_total_usd: 49.2,
      products_total_ves: 4488.74,
      surcharge_usd: 0,
      surcharge_ves: 0,
      total_usd: 49.2,
      total_ves: 4488.74,
      lines: [
        {
          id: "tx-c1",
          line_number: 1,
          product_id: "prod-1640",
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
        id: "ord-4920",
        order_number: "6401520",
        invoice_number: "551-001520",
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
    };

    const confirmCasheaSale = vi
      .spyOn(transactionsService, "confirmCasheaSale")
      .mockRejectedValueOnce(new ServiceError("Ya existe una Orden Cashea con ese número en este negocio", "P0001"))
      .mockResolvedValueOnce(casheaReceipt);

    const { client, onOpenChange } = renderOutModal();
    const watchedKeys = [
      productKeys.lists(BUSINESS_ID),
      productKeys.history(BUSINESS_ID, "prod-1640", null),
      movementKeys.business(BUSINESS_ID),
      transactionKeys.business(BUSINESS_ID),
      returnKeys.business(BUSINESS_ID),
      casheaKeys.business(BUSINESS_ID),
      cashCloseKeys.summaries(BUSINESS_ID),
      cashCloseKeys.unclosed(BUSINESS_ID),
      dashboardKeys.business(BUSINESS_ID),
    ];
    for (const key of watchedKeys) {
      client.setQueryData(key, ["cached"]);
    }

    await screen.findByText("91,2345 Bs.");
    await addSaleLine("PREC-1640", /Calzado precisión/, "3");

    fireEvent.click(screen.getByRole("switch", { name: "Pago con Cashea" }));

    fireEvent.change(screen.getByLabelText("N° de orden"), { target: { value: "6401520" } });
    fireEvent.change(screen.getByLabelText("N° de factura"), { target: { value: "551-001520" } });
    fireEvent.change(screen.getByLabelText("Total de la orden"), { target: { value: "49.20" } });
    fireEvent.change(screen.getByLabelText("Inicial"), { target: { value: "19.68" } });

    fireEvent.click(screen.getByRole("button", { name: /Registrar venta/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Confirmar venta Cashea")).toBeVisible();
    expect(within(dialog).getAllByText("$49.20").length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getAllByText("4.488,74 Bs.").length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText("$19.68")).toBeVisible();
    expect(within(dialog).getByText("1.795,49 Bs.")).toBeVisible();
    expect(within(dialog).getByText("$29.52")).toBeVisible();
    expect(within(dialog).getByText("2.693,25 Bs.")).toBeVisible();

    const confirmButton = within(dialog).getByRole("button", { name: "Registrar venta" });
    fireEvent.click(confirmButton);
    await waitFor(() => expect(confirmCasheaSale).toHaveBeenCalledTimes(1));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    fireEvent.click(confirmButton);
    await waitFor(() => expect(confirmCasheaSale).toHaveBeenCalledTimes(2));

    const [firstBiz, firstPayload] = confirmCasheaSale.mock.calls[0];
    const [secondBiz, secondPayload] = confirmCasheaSale.mock.calls[1];
    expect(firstBiz).toBe(BUSINESS_ID);
    expect(secondBiz).toBe(BUSINESS_ID);
    expect(secondPayload.requestId).toBe(firstPayload.requestId);
    expect(firstPayload).toMatchObject({
      exchangeRate: 91.2345,
      surchargeUsd: 0,
      lines: [{ product_id: "prod-1640", quantity: 3, price_usd: 16.4 }],
      cashea: {
        order_number: "6401520",
        invoice_number: "551-001520",
        total_usd: 49.2,
        paid_today_usd: 19.68,
        financed_usd: 29.52,
      },
    });

    for (const key of watchedKeys) {
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("pega el resumen de Cashea con cupón y recargo comercial ($89 + $1 = $90) y confirma sin discrepancia", async () => {
    const clipboardText = [
      "Detalle de orden #6401590",
      "En Progreso",
      "Plan de pago de $80.00",
      "Pagada",
      "$32.00",
      "Datos de la venta",
      "Factura",
      "551-001590",
      "Beneficio aplicado",
      "-$10.00",
      "Descuento aplicado",
      "Datos de comprador",
    ].join("\n");
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: vi.fn().mockResolvedValue(clipboardText) },
    });

    const confirmCasheaSale = vi.spyOn(transactionsService, "confirmCasheaSale").mockResolvedValueOnce({
      sale_id: "sale-cashea-90",
      business_id: BUSINESS_ID,
      user_id: "operator",
      date: "2026-12-27",
      time: "11:15:00",
      created_at: "2026-12-27T15:15:00Z",
      exchange_rate: 91.2345,
      products_total_usd: 89,
      products_total_ves: 8119.88,
      surcharge_usd: 1,
      surcharge_ves: 91.23,
      total_usd: 90,
      total_ves: 8211.11,
      lines: [
        {
          id: "tx-s1",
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
          id: "tx-s2",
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
      cashea_order: {
        id: "ord-90",
        order_number: "6401590",
        invoice_number: "551-001590",
        status: "pending",
        total_usd: 90,
        paid_today_usd: 32,
        paid_today_ves: 2919.5,
        financed_usd: 54,
        coupon_usd: 10,
        initial_coupon_usd: 4,
        receivable_usd: 58,
        receivable_ves: 5291.61,
        expected_net_usd: 51.67,
        exchange_rate: 91.2345,
        is_squared: true,
      },
    });

    try {
      const { onOpenChange } = renderOutModal();
      await screen.findByText("91,2345 Bs.");

      await addSaleLine("BOTA-50", /Bota cuero/, "1");
      await addSaleLine("SAND-39", /Sandalia clásica/, "1");
      fireEvent.change(screen.getByLabelText("Recargo USD"), { target: { value: "1" } });

      fireEvent.click(screen.getByRole("switch", { name: "Pago con Cashea" }));
      fireEvent.click(screen.getByRole("button", { name: "Pegar resumen" }));

      await waitFor(() => expect(screen.getByLabelText("N° de orden")).toHaveValue("6401590"));

      fireEvent.click(screen.getByRole("button", { name: /Registrar venta/ }));

      const dialog = await screen.findByRole("alertdialog");
      expect(within(dialog).getByText("Subtotal productos")).toBeVisible();
      expect(within(dialog).getByText("Recargo comercial")).toBeVisible();
      expect(within(dialog).getByText("Cupón de cuota inicial")).toBeVisible();
      expect(within(dialog).getByText("Cuenta por cobrar Cashea")).toBeVisible();
      expect(within(dialog).getByText("2.919,50 Bs.")).toBeVisible();
      expect(within(dialog).getByText("5.291,61 Bs.")).toBeVisible();
      expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole("button", { name: "Registrar venta" }));
      await waitFor(() => expect(confirmCasheaSale).toHaveBeenCalledTimes(1));
      expect(confirmCasheaSale.mock.calls[0][1]).toMatchObject({
        surchargeUsd: 1,
        cashea: {
          order_number: "6401590",
          invoice_number: "551-001590",
          total_usd: 90,
          paid_today_usd: 32,
          financed_usd: 54,
          coupon_usd: 10,
          initial_coupon_usd: 4,
        },
      });
      expect(onOpenChange).toHaveBeenCalledWith(false);
    } finally {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: originalClipboard });
    }
  });
});
