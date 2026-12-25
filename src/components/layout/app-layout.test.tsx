import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth";
import { businessKeys, useBusinessStore, useBusinessTransitionStore } from "@/features/business";
import { businessesService } from "@/services/businesses-service";
import type { Business, SessionUser } from "@/types";
import { AppLayout } from "./app-layout";

function DraftProbe() {
  const [draft, setDraft] = useState("");

  const switchToBusinessB = () => {
    useBusinessTransitionStore.getState().startTransition(businessB.id, businessB.name);
    useBusinessStore.getState().setActiveBusiness(businessB.id);
  };

  return (
    <div>
      <input aria-label="Borrador operativo" value={draft} onChange={(event) => setDraft(event.target.value)} />
      <button type="button" onClick={switchToBusinessB}>
        Cambiar a Estilos
      </button>
    </div>
  );
}

vi.mock("@tanstack/react-router", () => ({
  Outlet: () => <DraftProbe />,
  useRouter: () => ({ navigate: vi.fn() }),
  useRouterState: () => "/dashboard",
}));

vi.mock("@/components/layout/app-sidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/layout/app-topbar", () => ({ AppTopbar: () => null }));
vi.mock("@/components/layout/bottom-bar", () => ({ BottomBar: () => null }));
vi.mock("@/components/layout/offline-banner", () => ({ OfflineBanner: () => null }));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

const businessA: Business = {
  id: "10000000-0000-0000-0000-000000000001",
  name: "Full Calzado",
  slug: "full-calzado",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const businessB: Business = {
  id: "10000000-0000-0000-0000-000000000002",
  name: "Estilos",
  slug: "estilos",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const sessionUser: SessionUser = {
  id: "user-1",
  email: "operador@tienda.com",
  fullname: "Operador Multi",
  role: "employee",
  is_active: true,
  default_business_id: businessA.id,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  permissions: ["operations.use"],
  businessIds: [businessA.id, businessB.id],
};

function renderLayout() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(businessKeys.accessible(sessionUser.id), [businessA, businessB]);

  return render(
    <QueryClientProvider client={queryClient}>
      <AppLayout />
    </QueryClientProvider>,
  );
}

describe("AppLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(businessesService, "getAccessible").mockResolvedValue([businessA, businessB]);
    useBusinessTransitionStore.getState().finishTransition();
    useAuthStore.getState().setAuth(sessionUser);
    useBusinessStore.getState().syncBusinessContext(sessionUser, sessionUser.businessIds);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("aísla borradores al cambiar de Negocio sin cancelar la transición en curso", () => {
    vi.useFakeTimers();

    renderLayout();

    const input = screen.getByLabelText<HTMLInputElement>("Borrador operativo");
    fireEvent.change(input, { target: { value: "Venta pendiente en A" } });
    expect(input.value).toBe("Venta pendiente en A");

    fireEvent.click(screen.getByRole("button", { name: "Cambiar a Estilos" }));

    expect(screen.getByLabelText<HTMLInputElement>("Borrador operativo").value).toBe("");
    expect(screen.getByRole("status", { name: "Cambiando a Estilos" })).toBeInTheDocument();
    expect(useBusinessTransitionStore.getState().targetBusinessId).toBe(businessB.id);

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(useBusinessTransitionStore.getState().targetBusinessId).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("Ahora estás operando en Estilos");
  });

  it("muestra solo el perfil propio y limpia la transición al revocar permisos operativos", () => {
    renderLayout();

    act(() => {
      useBusinessTransitionStore.getState().startTransition(businessB.id, businessB.name);
      useAuthStore.getState().setAuth({ ...sessionUser, permissions: [], businessIds: [] });
    });

    expect(screen.getByText("Sin negocio asignado")).toBeInTheDocument();
    expect(screen.getByText(/Operador Multi/)).toBeInTheDocument();
    expect(useBusinessTransitionStore.getState().targetBusinessId).toBeNull();
  });
});
