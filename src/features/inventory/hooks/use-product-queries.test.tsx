import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useBusinessStore } from "@/features/business";
import { dashboardMetricsQueryOptions, dashboardProductStockAlertsQueryOptions } from "@/features/dashboard";
import { useAdjustProductStock } from "./use-product-mutations";
import { useProductDetail, useProducts } from "./use-product-queries";
import { useProductSearch } from "./use-product-search";

const request = vi.hoisted(() => vi.fn<typeof fetch>());
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://inventory.test", "test", {
      global: { fetch: request },
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
});

afterEach(() => {
  act(() => useBusinessStore.getState().clear());
});

it("reconcilia filtros paginados, ficha y Dashboard tras agotar un producto solo en su Negocio", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = Array.from({ length: 1000 }, (_, index) => ({
    product_id: String(index),
    code: String(index),
    description: "Bota",
    stock: 1,
    active: true,
  }));
  let adjusted = false;
  request.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const { p_business_id: business, p_alert_type: type, p_limit: limit } = JSON.parse(String(init?.body));
    const local = business === "centro";
    const stock = local ? (adjusted ? 0 : 4) : 2;
    const product = {
      business_id: business,
      code: "FC-101",
      description: "Sandalia",
      active: true,
      stock,
      stagnant_days: 30,
      stagnant_since: "2026-10-01",
    };
    if (url.pathname.endsWith("/get_dashboard_daily_metrics"))
      return Response.json({ low_stock_products: local ? (adjusted ? 1001 : 1000) : 1 });
    if (new Headers(init?.headers).get("Content-Profile") !== "api") return new Response(null, { status: 403 });
    if (url.pathname.endsWith("/adjust_product_stock")) {
      adjusted = true;
      return Response.json({ stock_after: 0 });
    }
    if (url.pathname.endsWith("/get_product_stock_status")) {
      return Response.json([
        {
          ...product,
          id: "target",
          is_low_stock: !local || adjusted,
          is_stagnant: stock > 0,
          has_commercial_exit: true,
        },
      ]);
    }
    const rows = local ? [...page] : [];
    const target = { ...product, product_id: "target" };
    if (type === "low_stock" && (!local || adjusted)) rows.unshift(target);
    if (type === "stagnant" && stock > 0) rows.push(target);
    const offset = Number(url.searchParams.get("offset"));
    return Response.json(rows.slice(offset, offset + (limit ?? 1000)));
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
      const adjustment = useAdjustProductStock();
      return {
        low: low.data,
        stagnant: stagnant.data,
        search,
        detail: detail.data,
        total: metrics.data?.low_stock_products,
        priorities: priorities.data,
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
    expect(result.current.low?.[0]).toMatchObject({ id: "target", stock: 0 });
    expect(result.current.detail).toMatchObject({ isStagnant: false, isLowStock: true, product: { stock: 0 } });
  });

  act(() => useBusinessStore.setState({ activeBusinessId: "norte" }));
  await waitFor(() => {
    expect(result.current.total).toBe(1);
    expect(result.current.low).toHaveLength(1);
    expect(result.current.stagnant).toHaveLength(1);
    expect(result.current.priorities).toHaveLength(1);
    expect(result.current.detail).toMatchObject({ isStagnant: true, product: { business_id: "norte", stock: 2 } });
  });
});
