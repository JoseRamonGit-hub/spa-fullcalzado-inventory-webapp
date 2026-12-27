import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, skipToken } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { casheaService } from "@/services/cashea-service";
import { useBusinessStore } from "@/features/business";
import { casheaKeys, useCasheaOrderCounts, useCasheaOrders, useCasheaReceivableSummary } from "./use-cashea-queries";

const BUSINESS_ID = "business-1";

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

  afterEach(() => {
    testQueryClient?.clear();
    useBusinessStore.getState().clear();
  });

  it("keeps live queryFn intact when enabled is false so refetchQueries works without skipToken errors", async () => {
    const mockGetOrders = vi.spyOn(casheaService, "getOrders").mockResolvedValue([]);
    const mockGetOrderCounts = vi
      .spyOn(casheaService, "getOrderCounts")
      .mockResolvedValue({ pending: 0, collected: 0, voided: 0, all: 0 });
    const mockGetReceivableSummary = vi.spyOn(casheaService, "getReceivableSummary").mockResolvedValue({
      financed_usd: 0,
      expected_net_usd: 0,
      orders_count: 0,
      oldest_sale_date: null,
      initial_coupon_usd: 0,
      receivable_usd: 0,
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

    const refetchResult = await act(() => result.current.orders.refetch());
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
});
