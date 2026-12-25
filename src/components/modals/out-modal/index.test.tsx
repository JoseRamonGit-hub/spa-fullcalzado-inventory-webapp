import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore } from "@/features/business";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import { productsService } from "@/services/products-service";
import { OutModal } from "./index";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

const BUSINESS_ID = "10000000-0000-0000-0000-000000000001";

function renderOutModal() {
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
  ]);

  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <OutModal isOpen onOpenChange={vi.fn()} />
      </TooltipProvider>
    </QueryClientProvider>,
  );

  return { getCurrentRate };
}

async function addSaleLine(quantity: string) {
  const searchInput = await screen.findByPlaceholderText("Buscar por código o descripción…");
  fireEvent.change(searchInput, { target: { value: "PREC-1640" } });
  fireEvent.click(await screen.findByRole("option", { name: /Calzado precisión/ }));
  fireEvent.change(screen.getByLabelText("Cantidad"), { target: { value: quantity } });
  fireEvent.click(screen.getByRole("button", { name: "Agregar producto" }));
  await screen.findByPlaceholderText("Buscar por código o descripción…");
}

describe("OutModal preview parity", () => {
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

    await addSaleLine("3");
    expect((await screen.findAllByText("$49.20")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4.488,74 Bs.").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: "Eliminar PREC-1640" }));
    expect(screen.getByText("Sin productos")).toBeVisible();

    await addSaleLine("1");
    await addSaleLine("1");
    await addSaleLine("1");

    const linesTable = screen.getByRole("table");
    expect(within(linesTable).getAllByText("1.496,25 Bs.")).toHaveLength(2);
    expect(within(linesTable).getByText("1.496,24 Bs.")).toBeVisible();
    expect(screen.getAllByText("$49.20").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("4.488,74 Bs.").length).toBeGreaterThanOrEqual(1);
    expect(getCurrentRate).toHaveBeenCalledTimes(1);
  });
});
