import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { transactionKeys } from "./use-transaction-queries";
import { useCreateSale } from "./use-transaction-mutations";
import { transactionsService } from "@/services/transactions-service";
import { useBusinessStore } from "@/features/business";
import { movementKeys } from "@/features/movements";
import { cashCloseKeys } from "@/features/cash-closes";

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

describe("useTransactions Hook", () => {
  describe("Mutations", () => {
    it("useCreateSale invalida los datos del Negocio de la Venta", async () => {
      const createSaleSpy = vi.spyOn(transactionsService, "createSale").mockResolvedValueOnce(undefined);
      const invalidateSpy = vi.spyOn(testQueryClient, "invalidateQueries");

      const { result } = renderHook(() => useCreateSale(), { wrapper });

      const payload = {
        p_items: [{ product_id: "prod-1", quantity: 2, price_usd: 10, price_ves: 350 }],
        p_exchange_rate: 35,
      };
      result.current.mutate(payload);

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(createSaleSpy).toHaveBeenCalledWith(BUSINESS_ID, payload);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: transactionKeys.business(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["products", BUSINESS_ID] });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: movementKeys.business(BUSINESS_ID) });
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: cashCloseKeys.summaries(BUSINESS_ID) });
    });
  });
});
