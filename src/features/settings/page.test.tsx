import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { casheaService } from "@/services/cashea-service";
import { exchangeRatesService } from "@/services/exchange-rates-service";
import type { Permission } from "@/types";
import { SettingsPage } from "./page";

describe("SettingsPage permisos de configuración Cashea", () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    while (cleanups.length > 0) cleanups.pop()?.();
  });

  function renderSettingsPage(role: "admin" | "employee", permissions: Permission[]) {
    const businessId = "10000000-0000-0000-0000-000000000001";
    useAuthStore.getState().setAuth({
      id: "user-1",
      default_business_id: businessId,
      email: `${role}@tienda.com`,
      fullname: role === "admin" ? "Admin" : "Empleado",
      role,
      is_active: true,
      permissions,
      businessIds: [businessId],
      created_at: null,
      updated_at: null,
    });
    useBusinessStore.setState({ activeBusinessId: businessId });

    const getCurrentSpy = vi.spyOn(exchangeRatesService, "getCurrent").mockResolvedValue({
      id: "rate-1",
      business_id: businessId,
      rate: 80,
      source: "manual",
      updated_by: "user-1",
      updated_at: "2026-11-25T12:00:00Z",
    });
    const getSettingsSpy = vi.spyOn(casheaService, "getSettings").mockResolvedValue({
      serviceFeePct: 4,
      advanceFeePct: 4,
      ivaPct: 16,
      islrPct: 2,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    cleanups.push(() => {
      queryClient.clear();
      getCurrentSpy.mockRestore();
      getSettingsSpy.mockRestore();
    });

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <SettingsPage />
        </TooltipProvider>
      </QueryClientProvider>,
    );
    return { getSettingsSpy };
  }

  it("oculta la configuración de tasas Cashea al empleado sin permiso cashea.configure", async () => {
    const { getSettingsSpy } = renderSettingsPage("employee", ["operations.use"]);
    expect(await screen.findByText("Tasa de cambio")).toBeInTheDocument();
    expect(screen.queryByText("Tasas de Cashea")).not.toBeInTheDocument();
    expect(getSettingsSpy).not.toHaveBeenCalled();
  });

  it("muestra la configuración de tasas Cashea al administrador con permiso cashea.configure", async () => {
    const { getSettingsSpy } = renderSettingsPage("admin", ["operations.use", "cashea.configure"]);
    expect(await screen.findByText("Tasas de Cashea")).toBeInTheDocument();
    expect(await screen.findByText("16 %")).toBeInTheDocument();
    expect(getSettingsSpy).toHaveBeenCalledTimes(1);
  });
});
