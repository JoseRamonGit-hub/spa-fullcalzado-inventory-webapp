import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { useBusinessStore } from "@/features/business";
import { DashboardServiceError, dashboardService } from "@/services/dashboard-service";
import type { DashboardSalesPeriodRequest } from "@/types";
import { useDashboardSalesPeriod } from "./use-dashboard-metrics";

function createWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("useDashboardSalesPeriod", () => {
  let getSalesPeriodSpy: MockInstance<typeof dashboardService.getSalesPeriod>;

  beforeEach(() => {
    vi.clearAllMocks();
    getSalesPeriodSpy = vi.spyOn(dashboardService, "getSalesPeriod").mockResolvedValue({ preset: "week" } as never);
    useBusinessStore.setState({ activeBusinessId: "business-1" });
  });

  it("no consulta mientras el rango personalizado esté incompleto", () => {
    renderHook(() => useDashboardSalesPeriod(null), { wrapper: createWrapper() });

    expect(getSalesPeriodSpy).not.toHaveBeenCalled();
  });

  it("no muestra las cifras anteriores mientras se carga otro Negocio", async () => {
    const { result } = renderHook(() => useDashboardSalesPeriod({ preset: "week" }), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    getSalesPeriodSpy.mockImplementationOnce(() => new Promise(() => {}));
    act(() => {
      useBusinessStore.setState({ activeBusinessId: "business-2" });
    });
    expect(result.current.data).toBeUndefined();
  });

  it("cancela la solicitud anterior al cambiar de período", async () => {
    let firstSignal: AbortSignal | undefined;
    getSalesPeriodSpy.mockImplementation((_businessId, request, signal) => {
      if (request.preset === "week") {
        firstSignal = signal;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
        });
      }

      return Promise.resolve({ preset: "month" } as never);
    });

    const { result, rerender } = renderHook(
      ({ request }: { request: DashboardSalesPeriodRequest }) => useDashboardSalesPeriod(request),
      {
        initialProps: { request: { preset: "week" } },
        wrapper: createWrapper(),
      },
    );
    await waitFor(() => expect(firstSignal).toBeInstanceOf(AbortSignal));

    rerender({ request: { preset: "month" } });

    await waitFor(() => expect(firstSignal?.aborted).toBe(true));
    await waitFor(() => expect(result.current.data?.preset).toBe("month"));
  });

  it("no repite automáticamente errores de acceso", async () => {
    getSalesPeriodSpy.mockRejectedValue(new DashboardServiceError("permission denied", "access"));

    const { result } = renderHook(() => useDashboardSalesPeriod({ preset: "week" }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getSalesPeriodSpy).toHaveBeenCalledOnce();
  });
});
