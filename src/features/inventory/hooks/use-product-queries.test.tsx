import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { dashboardMetricsQueryOptions, dashboardProductStockAlertsQueryOptions } from "@/features/dashboard";
import { useAdjustProductStock } from "./use-product-mutations";
import { useProductDetail, useProducts } from "./use-product-queries";
import { useProductSearch } from "./use-product-search";
import { productsService } from "@/services/products-service";
import { dashboardService } from "@/services/dashboard-service";
import type { InventoryProduct } from "@/types";

afterEach(() => {
  vi.restoreAllMocks();
  act(() => useBusinessStore.getState().clear());
});

it("reconcilia filtros paginados, ficha y Dashboard tras agotar un producto solo en su Negocio", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const target: InventoryProduct = {
    business_id: "centro",
    id: "target",
    code: "FC-101",
    description: "Sandalia",
    stock: 4,
    active: true,
    price_usd: 10,
    created_at: null,
    updated_at: null,
    stagnantDays: 30,
    stagnantSince: "2026-10-01",
  };
  const page = Array.from({ length: 1000 }, (_, index) => ({
    ...target,
    id: String(index),
    code: String(index),
    stock: 1,
    description: "Bota",
  }));
  const other = { ...target, business_id: "norte", stock: 2 };
  const exhausted = { ...target, stock: 0 };
  let adjusted = false;
  vi.spyOn(productsService, "adjustStock").mockImplementation(async () => {
    adjusted = true;
    return {
      business_id: "centro",
      product_id: "target",
      stock_before: 4,
      stock_after: 0,
      quantity: -4,
      reason: "Conteo físico",
      user_id: "user",
      movement_id: "count",
      created_at: "2026-11-01T12:00:00Z",
    };
  });
  vi.spyOn(productsService, "getAll").mockImplementation(async (business, _range, status) => {
    if (business === "norte") return [other];
    if (status === "low_stock") return adjusted ? [exhausted, ...page] : page;
    return adjusted ? page : [...page, target];
  });
  vi.spyOn(productsService, "getDetail").mockImplementation(async (business) => ({
    product: business === "norte" ? other : adjusted ? exhausted : target,
    isLowStock: business === "norte" || adjusted,
    isStagnant: business === "norte" || !adjusted,
    stagnantDays: 30,
    stagnantSince: "2026-10-01",
    hasCommercialExit: true,
    lastSaleAt: null,
  }));
  vi.spyOn(dashboardService, "getDailyMetrics").mockImplementation(async (business) => ({
    low_stock_products: business === "norte" ? 1 : adjusted ? 1001 : 1000,
    dashboard_date: "2026-11-01",
    total_billed_usd: 0,
    total_produced_usd: 0,
    returns_credit_usd: 0,
    billed_operations: 0,
    units_sold: 0,
    stock_units: 0,
    products_in_stock: 0,
    exchange_rate: null,
    exchange_rate_source: null,
    exchange_rate_updated_at: null,
  }));
  vi.spyOn(dashboardService, "getProductStockAlerts").mockImplementation(async (business, type) => {
    const hasTarget = type === "low_stock" ? adjusted : !adjusted;
    const first = type === "low_stock" ? exhausted : target;
    const products = business === "norte" ? [other] : hasTarget ? [first, ...page.slice(0, 4)] : page.slice(0, 5);
    return products.map((product, index) => ({ ...product, productId: product.id, rank: index + 1, type }));
  });

  useBusinessStore.setState({ activeBusinessId: "centro" });
  const { result } = renderHook(
    () => {
      const business = useBusinessStore((state) => state.activeBusinessId);
      const low = useProducts({ stockStatus: "low_stock" });
      const stagnant = useProducts({ stockStatus: "stagnant" });
      const search = useProductSearch(stagnant.data);
      const detail = useProductDetail("target");
      const metrics = useQuery(dashboardMetricsQueryOptions(business));
      const priorities = useQuery(dashboardProductStockAlertsQueryOptions(business, "low_stock"));
      const stagnantPriorities = useQuery(dashboardProductStockAlertsQueryOptions(business, "stagnant"));
      const adjustment = useAdjustProductStock();
      return {
        low: low.data,
        stagnant: stagnant.data,
        search,
        detail: detail.data,
        total: metrics.data?.low_stock_products,
        priorities: priorities.data,
        stagnantPriorities: stagnantPriorities.data,
        adjustment,
      };
    },
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> },
  );

  act(() => result.current.search.setSearchInput("FC-101"));
  await waitFor(() => {
    expect(result.current.search.filteredProducts).toHaveLength(1);
    expect(result.current.low).toHaveLength(1000);
    expect(result.current.stagnant).toHaveLength(1001);
    expect(result.current.total).toBe(1000);
    expect(result.current.priorities).toHaveLength(5);
    expect(result.current.stagnantPriorities?.[0]).toMatchObject({ productId: "target", stagnantDays: 30 });
    expect(result.current.detail).toMatchObject({ isStagnant: true, stagnantDays: 30 });
  });

  await act(() =>
    result.current.adjustment.mutateAsync({
      p_business_id: "centro",
      p_product_id: "target",
      p_expected_stock: 4,
      p_new_stock: 0,
      p_request_id: "count",
      p_reason: "Conteo físico",
    }),
  );
  await waitFor(() => {
    expect(result.current.search.filteredProducts).toHaveLength(0);
    expect(result.current.stagnant).toHaveLength(1000);
    expect(result.current.low).toHaveLength(1001);
    expect(result.current.total).toBe(1001);
    expect(result.current.priorities?.[0]).toMatchObject({ productId: "target", stock: 0 });
    expect(result.current.stagnantPriorities?.map((item) => item.productId)).not.toContain("target");
    expect(result.current.low?.[0]).toMatchObject({ id: "target", stock: 0 });
    expect(result.current.detail).toMatchObject({ isStagnant: false, isLowStock: true, product: { stock: 0 } });
  });

  act(() => useBusinessStore.setState({ activeBusinessId: "norte" }));
  await waitFor(() => {
    expect(result.current.total).toBe(1);
    expect(result.current.low).toHaveLength(1);
    expect(result.current.stagnant).toHaveLength(1);
    expect(result.current.priorities).toHaveLength(1);
    expect(result.current.stagnantPriorities).toHaveLength(1);
    expect(result.current.detail).toMatchObject({ isStagnant: true, product: { business_id: "norte", stock: 2 } });
  });
});
