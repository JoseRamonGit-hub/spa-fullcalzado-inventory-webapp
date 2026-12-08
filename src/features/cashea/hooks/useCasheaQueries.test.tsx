import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, skipToken } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { casheaService } from "@/services/casheaService";
import { useBusinessStore } from "@/features/business/store/useBusinessStore";
import { casheaKeys, useCasheaOrderCounts, useCasheaOrders, useCasheaReceivableSummary } from "./useCasheaQueries";

vi.mock("@/services/casheaService", () => ({
  casheaService: {
    getOrders: vi.fn(),
    getOrderCounts: vi.fn(),
    getReceivableSummary: vi.fn(),
  },
}));

const BUSINESS_ID = "business-1";
const mockGetOrders = vi.mocked(casheaService.getOrders);
const mockGetOrderCounts = vi.mocked(casheaService.getOrderCounts);
const mockGetReceivableSummary = vi.mocked(casheaService.getReceivableSummary);

let testQueryClient: QueryClient;

function createWrapper() {
  testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={testQueryClient}>{children}</QueryClientProvider>;
  };
}

describe("useCasheaQueries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBusinessStore.setState({
      userId: "user-1",
      activeBusinessId: BUSINESS_ID,
      selectedBusinessByUser: {},
    });
  });

  it("keeps live queryFn intact when enabled is false so refetchQueries works without skipToken errors", async () => {
    mockGetOrders.mockResolvedValue([]);
    mockGetOrderCounts.mockResolvedValue({ pending: 0, collected: 0, voided: 0, all: 0 });
    mockGetReceivableSummary.mockResolvedValue({
      financed_usd: 0,
      expected_net_usd: 0,
      orders_count: 0,
      oldest_sale_date: null,
      initial_coupon_usd: 0,
      total_usd: 0,
      paid_today_usd: 0,
      service_fee_usd: 0,
      iva_usd: 0,
      islr_usd: 0,
      advance_discount_usd: 0,
    });

    const filter = { status: "pending" as const };
    const range = { from: "2026-08-01", to: "2026-08-31" };

    const { result, unmount } = renderHook(
      () => ({
        orders: useCasheaOrders(filter, false),
        counts: useCasheaOrderCounts(range, false),
        summary: useCasheaReceivableSummary(range, false),
      }),
      { wrapper: createWrapper() },
    );

    expect(mockGetOrders).not.toHaveBeenCalled();
    expect(mockGetOrderCounts).not.toHaveBeenCalled();
    expect(mockGetReceivableSummary).not.toHaveBeenCalled();

    const ordersQuery = testQueryClient.getQueryCache().find({
      queryKey: casheaKeys.orderList(BUSINESS_ID, filter),
    });
    const summaryQuery = testQueryClient.getQueryCache().find({
      queryKey: casheaKeys.receivableSummary(BUSINESS_ID, range),
    });

    expect(ordersQuery?.options.queryFn).not.toBe(skipToken);
    expect(summaryQuery?.options.queryFn).not.toBe(skipToken);

    const refetchResult = await result.current.orders.refetch();
    expect(refetchResult.isSuccess).toBe(true);
    expect(mockGetOrders).toHaveBeenCalledTimes(1);

    unmount();
    expect(ordersQuery?.isDisabled()).toBe(false);
    await testQueryClient.refetchQueries({
      queryKey: casheaKeys.orderList(BUSINESS_ID, filter),
      type: "all",
    });

    await waitFor(() => expect(mockGetOrders).toHaveBeenCalledTimes(2));
  });

  it("does not fetch when activeBusinessId is null even if enabled is true", () => {
    useBusinessStore.setState({
      userId: "user-1",
      activeBusinessId: null,
      selectedBusinessByUser: {},
    });

    const { result } = renderHook(() => useCasheaOrders({ status: "pending" }, true), {
      wrapper: createWrapper(),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockGetOrders).not.toHaveBeenCalled();
  });
});
