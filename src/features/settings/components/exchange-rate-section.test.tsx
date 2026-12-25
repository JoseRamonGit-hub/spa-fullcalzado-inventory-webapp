import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import type { ExchangeRate, Permission, SessionUser } from "@/types";
import { ExchangeRateSection } from "./exchange-rate-section";

const STORE_A = "10000000-0000-0000-0000-000000000001";
const STORE_B = "10000000-0000-0000-0000-000000000002";

function makeUser(permissions: Permission[] = ["operations.use"]): SessionUser {
  return {
    id: "user-1",
    email: "operador@tienda.com",
    fullname: "Operador",
    role: "employee",
    is_active: true,
    default_business_id: STORE_A,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: null,
    permissions,
    businessIds: [STORE_A, STORE_B],
  };
}

function makeRate(overrides: Partial<ExchangeRate> = {}): ExchangeRate {
  return {
    id: "rate-1",
    business_id: STORE_A,
    rate: 90,
    source: "manual",
    updated_by: "user-1",
    updated_at: "2026-12-25T14:00:00Z",
    ...overrides,
  };
}

function renderSection(queryClient: QueryClient) {
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return render(<ExchangeRateSection />, { wrapper: Wrapper });
}

describe("ExchangeRateSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: makeUser() });
    useBusinessStore.setState({ userId: "user-1", activeBusinessId: STORE_A });
  });

  it("muestra tasa vigente, registra cuatro decimales y muestra el historial sin alterar otra tienda", async () => {
    const savedRate = makeRate({ id: "rate-2", rate: 91.2345, updated_at: "2026-12-25T15:00:00Z" });
    const getCurrentSpy = vi
      .spyOn(exchangeRatesService, "getCurrent")
      .mockResolvedValueOnce(makeRate({ rate: 87.75 }))
      .mockResolvedValueOnce(savedRate);
    const createSpy = vi.spyOn(exchangeRatesService, "create").mockResolvedValueOnce(savedRate);
    const getHistorySpy = vi
      .spyOn(exchangeRatesService, "getHistory")
      .mockResolvedValueOnce([savedRate, makeRate({ id: "rate-bcv", rate: 87.75, source: "bcv" })]);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const storeBRate = makeRate({ id: "rate-b", business_id: STORE_B, rate: 88.25 });
    queryClient.setQueryData(["exchangeRate", STORE_B, "current"], storeBRate);

    renderSection(queryClient);

    const input = await screen.findByLabelText("Tasa vigente");
    expect(input).toHaveValue("87.75");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "91.2345" } });
    const saveButton = screen.getByRole("button", { name: "Guardar" });
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    await waitFor(() =>
      expect(createSpy).toHaveBeenCalledWith(STORE_A, {
        rate: 91.2345,
        source: "manual",
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Tasa actualizada a 91,2345 Bs.");
    expect(queryClient.getQueryData(["exchangeRate", STORE_B, "current"])).toEqual(storeBRate);
    expect(queryClient.getQueryState(["exchangeRate", STORE_B, "current"])?.isInvalidated).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Ver historial" }));
    expect(await screen.findByText("91,2345 Bs.")).toBeVisible();
    expect(screen.getByText("87,75 Bs.")).toBeVisible();
    expect(screen.getByText("BCV")).toBeVisible();
    expect(getHistorySpy).toHaveBeenCalledWith(STORE_A);
    expect(getCurrentSpy).toHaveBeenCalledWith(STORE_A);
  });

  it("impide editar o guardar sin permiso operativo y conserva el borrador sin recarga automática", async () => {
    const getCurrentSpy = vi.spyOn(exchangeRatesService, "getCurrent").mockResolvedValue(makeRate({ rate: 90 }));
    const createSpy = vi.spyOn(exchangeRatesService, "create");

    useAuthStore.setState({ user: makeUser([]) });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = renderSection(queryClient);

    const disabledInput = await screen.findByLabelText("Tasa vigente");
    expect(disabledInput).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(createSpy).not.toHaveBeenCalled();

    unmount();

    useAuthStore.setState({ user: makeUser(["operations.use"]) });
    const editableClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderSection(editableClient);

    const input = await screen.findByLabelText("Tasa vigente");
    fireEvent.change(input, { target: { value: "91.2345" } });
    expect(input).toHaveValue("91.2345");
    expect(getCurrentSpy).toHaveBeenCalledTimes(2);
  });
});
