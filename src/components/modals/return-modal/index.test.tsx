import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { ReturnModal } from "./index";

vi.mock("@/services/exchangeRatesService", () => ({
  exchangeRatesService: {
    getCurrent: vi.fn().mockResolvedValue({ rate: 90 }),
  },
}));

vi.mock("@/services/productsService", () => ({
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

async function renderReturnModal(role: "admin" | "employee") {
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
          <ReturnModal isOpen onOpenChange={vi.fn()} />
        </TooltipProvider>
      </QueryClientProvider>,
    );
  });
}

describe("ReturnModal", () => {
  it.each(["employee", "admin"] as const)(
    "muestra la guía contextual para compras con Cashea distinguiendo orden vigente y orden cancelada para %s",
    async (role) => {
      await renderReturnModal(role);

      const dialog = screen.getByRole("dialog", { name: "Devolución" });
      const guide = within(dialog).getByRole("note", { name: "Guía para compras con Cashea" });

      expect(guide).toHaveTextContent(/Orden vigente/i);
      expect(guide).toHaveTextContent(/sin anular la Orden Cashea/i);
      expect(guide).toHaveTextContent(/Orden cancelada/i);
      expect(guide).toHaveTextContent(/Devolución del cliente/i);
      expect(guide).toHaveTextContent(/Inicial/i);
    },
  );
});
