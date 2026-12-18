import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { movementKeys } from "./use-movement-queries";
import { useCreateManyMovements } from "./use-movement-mutations";
import { inventoryMovementsService } from "@/services/inventory-movements-service";
import { useBusinessStore } from "@/features/business";

const BUSINESS_ID = "business-1";

let testQueryClient: QueryClient;

beforeEach(() => {
  testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  vi.clearAllMocks();
  useBusinessStore.setState({
    userId: "user-1",
    activeBusinessId: BUSINESS_ID,
    selectedBusinessByUser: {},
  });
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>
);

describe("useMovements Hook", () => {
  describe("useCreateManyMovements (Mutation)", () => {
    it("debe crear movimientos exitosamente e invalidar la query keys de listado", async () => {
      const createManySpy = vi.spyOn(inventoryMovementsService, "createMany").mockResolvedValueOnce([]);

      // Spy on invalidateQueries to see if cache triggers are correct
      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");

      const { result } = renderHook(() => useCreateManyMovements(), { wrapper });

      const payload = [{ product_id: "prod-1", quantity: 10, type: "entry" as const, user_id: "user-1" }];

      result.current.mutate(payload);

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(createManySpy).toHaveBeenCalledWith(BUSINESS_ID, payload);
      // Ensure specific keys are invalidated properly
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["products", BUSINESS_ID] });
    });
  });
});
