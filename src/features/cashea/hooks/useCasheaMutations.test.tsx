import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { returnsService } from "@/services/returnsService";
import { useProcessLiveCasheaReturn } from "./useCasheaMutations";

vi.mock("@/services/returnsService", () => ({
  returnsService: { processReturn: vi.fn().mockResolvedValue(undefined) },
}));

it("invalida las consultas del negocio activo después de registrar una devolución con Cashea vigente", async () => {
  const businessId = "business-1";
  const previousBusinessId = useBusinessStore.getState().activeBusinessId;
  useBusinessStore.setState({ activeBusinessId: businessId });
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result, unmount } = renderHook(useProcessLiveCasheaReturn, { wrapper });
  const payload = {
    p_type: "refund" as const,
    p_origin_sale_id: "sale-1",
    p_pending_cashea_order_id: "order-1",
    p_returned_items: [{ product_id: "product-1", quantity: 1, price_usd: 25, price_ves: 2500 }],
    p_exchange_rate: 100,
  };

  try {
    await act(async () => {
      await result.current.mutateAsync(payload);
    });

    expect(returnsService.processReturn).toHaveBeenCalledExactlyOnceWith(businessId, payload);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining(
        ["cashea", "returns", "transactions", "products", "movements", "cash-closes", "dashboard"].map((root) => [
          root,
          businessId,
        ]),
      ),
    );
  } finally {
    unmount();
    queryClient.clear();
    useBusinessStore.setState({ activeBusinessId: previousBusinessId });
  }
});
