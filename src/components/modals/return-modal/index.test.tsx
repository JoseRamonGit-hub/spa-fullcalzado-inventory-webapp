import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { ReturnModal } from "./";

const navigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@/services/exchange-rates-service", () => ({
  exchangeRatesService: {
    getCurrent: vi.fn().mockResolvedValue({ rate: 90 }),
  },
}));

vi.mock("@/services/products-service", () => ({
  productsService: {
    getAll: vi.fn().mockResolvedValue([]),
  },
}));

const BUSINESS_ID = "business-1";

let activeQueryClient: QueryClient | null = null;

afterEach(() => {
  activeQueryClient?.clear();
  activeQueryClient = null;
  act(() => {
    useAuthStore.getState().clearAuth();
    useBusinessStore.getState().clear();
  });
  vi.clearAllMocks();
});

async function renderReturnModal(role: "admin" | "employee", onOpenChange = vi.fn()) {
  useAuthStore.getState().setAuth({
    id: "user-1",
    default_business_id: BUSINESS_ID,
    email: role === "admin" ? "admin@example.com" : "employee@example.com",
    fullname: role === "admin" ? "Admin" : "Empleado",
    role,
    is_active: true,
    permissions: role === "admin" ? ["operations.use", "returns.refund"] : ["operations.use"],
    businessIds: [BUSINESS_ID],
    created_at: null,
    updated_at: null,
  });
  useBusinessStore.setState({ activeBusinessId: BUSINESS_ID });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  activeQueryClient = queryClient;

  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ReturnModal isOpen onOpenChange={onOpenChange} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  });

  return { onOpenChange };
}

describe("ReturnModal", () => {
  it.each(["employee", "admin"] as const)(
    "muestra el acceso compacto a Cashea con ayuda bajo demanda y navegación directa para %s",
    async (role) => {
      const { onOpenChange } = await renderReturnModal(role);

      const dialog = screen.getByRole("dialog", { name: "Devolución" });
      const guide = within(dialog).getByRole("note", { name: "Guía para compras con Cashea" });

      expect(guide).toHaveTextContent("¿Compra con Cashea?");
      expect(guide).not.toHaveTextContent(/Orden pendiente/i);
      expect(
        within(guide).getByRole("button", { name: "Ver cómo registrar devoluciones con Cashea" }),
      ).toBeInTheDocument();

      fireEvent.click(within(guide).getByRole("button", { name: "Ir a Cashea" }));

      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(navigate).toHaveBeenCalledWith({ to: "/receivables/cashea" });
    },
  );
});
