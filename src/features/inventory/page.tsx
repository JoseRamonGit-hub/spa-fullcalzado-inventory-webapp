import { useState, useCallback, useMemo, useRef } from "react";
import { useProducts } from "./hooks/useProductQueries";
import { useProductSearch } from "./hooks/useProductSearch";
import { Topbar } from "./components/topbar";
import { DataTable } from "@/components/ui/data-table";
import { getColumns } from "./columns";
import { EditProductModal } from "./components/edit-product-modal";
import { AdjustProductStockModal } from "./components/adjust-product-stock-modal";
import { ToggleStatusModal } from "./components/toggle-status-modal";
import { MobileActionDrawer } from "./components/mobile-action-drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CalendarDateRange, Product } from "@/types";
import { getSingleCalendarDate } from "@/utils/formatters";
import { useAuthStore } from "@/features/auth/store/useAuthStore";
import { useExchangeRate } from "@/features/exchange-rates/hooks/useExchangeRateQueries";
import { Route } from "@/routes/_app/inventory";
import { useNavigate } from "@tanstack/react-router";
import type { SortingState } from "@tanstack/react-table";
import { InventoryAlertContext } from "./components/inventory-alert-context";

export function InventoryPage() {
  const { from, to, status } = Route.useSearch();
  const effectiveRange: CalendarDateRange = status ? {} : { from, to };
  const hasDateFilter = Boolean(effectiveRange.from || effectiveRange.to);
  const isSingleDay = Boolean(getSingleCalendarDate(effectiveRange));
  const navigate = useNavigate({ from: "/inventory" });
  const stockStatusFilterRef = useRef<HTMLSelectElement>(null);

  const setRange = (nextRange: CalendarDateRange) => {
    navigate({ search: (prev) => ({ ...prev, from: nextRange.from, to: nextRange.to }) });
  };

  const { data: products, isLoading, isError, isFetching, refetch } = useProducts(effectiveRange, status);
  const { data: exchangeRateData, isLoading: isExchangeRateLoading, isError: isExchangeRateError } = useExchangeRate();
  const isMobile = useIsMobile();
  const isAdmin = useAuthStore((state) => state.user?.role === "admin");

  const { searchInput, setSearchInput, filteredProducts } = useProductSearch(products);
  const hasActiveFilters = Boolean(searchInput.trim() || hasDateFilter || status);
  const emptyMessage = searchInput.trim()
    ? "No se encontraron productos con la búsqueda actual."
    : status === "low_stock"
      ? "No hay productos con stock bajo."
      : status === "stagnant"
        ? "No hay productos estancados."
        : isSingleDay
          ? "No hay productos creados en la fecha seleccionada."
          : hasDateFilter
            ? "No hay productos creados en el rango seleccionado."
            : "No hay productos registrados.";
  const [sorting, setSorting] = useState<SortingState>([]);

  // Action modals state
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [adjustStockProduct, setAdjustStockProduct] = useState<Product | null>(null);
  const [toggleStatusProduct, setToggleStatusProduct] = useState<Product | null>(null);
  const [mobileActionProduct, setMobileActionProduct] = useState<Product | null>(null);

  const handleRowClick = useCallback(
    (product: Product) => {
      if (isMobile) {
        setMobileActionProduct(product);
        return;
      }

      navigate({ to: "/inventory/$productId", params: { productId: product.id } });
    },
    [isMobile, navigate],
  );

  const openProductDetail = (product: Product) => {
    setMobileActionProduct(null);
    navigate({ to: "/inventory/$productId", params: { productId: product.id } });
  };

  const tableMeta = useMemo(
    () => ({
      onEdit: (product: Product) => setEditProduct(product),
      onAdjustStock: (product: Product) => setAdjustStockProduct(product),
      onToggleStatus: (product: Product) => setToggleStatusProduct(product),
    }),
    [],
  );

  const columns = useMemo(
    () =>
      getColumns({
        exchangeRate: exchangeRateData?.rate,
        isExchangeRateLoading,
        isExchangeRateError,
        isAdmin,
        showStagnantDays: status === "stagnant",
      }),
    [exchangeRateData?.rate, isAdmin, isExchangeRateError, isExchangeRateLoading, status],
  );

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <Topbar
        search={searchInput}
        onSearchChange={setSearchInput}
        from={effectiveRange.from}
        to={effectiveRange.to}
        onRangeChange={setRange}
        stockStatus={status}
        stockStatusRef={stockStatusFilterRef}
        onStockStatusChange={(value) => {
          setSorting([]);
          navigate({
            search: (prev) => ({
              ...prev,
              from: value ? undefined : prev.from,
              to: value ? undefined : prev.to,
              status: value,
            }),
          });
        }}
      />

      {status ? (
        <InventoryAlertContext
          status={status}
          totalCount={products?.length ?? 0}
          visibleCount={filteredProducts.length}
          isLoading={isLoading}
          isError={isError && products === undefined}
          hasCustomSorting={sorting.length > 0}
          onResetRecommendedOrder={() => setSorting([])}
          onClear={() => {
            setSorting([]);
            navigate({ search: (prev) => ({ ...prev, status: undefined }) });
            stockStatusFilterRef.current?.focus();
          }}
        />
      ) : null}

      <DataTable
        columns={columns}
        data={filteredProducts}
        isLoading={isLoading}
        errorState={
          isError && !products
            ? { title: "No pudimos cargar el inventario", onRetry: refetch, isRetrying: isFetching }
            : undefined
        }
        emptyMessage={hasActiveFilters ? emptyMessage : "No hay productos registrados."}
        onRowClick={handleRowClick}
        getRowAriaLabel={(product) => `Abrir producto ${product.code}`}
        meta={tableMeta}
        getRowId={(row) => row.id}
        scrollAreaLabel="Inventario"
        sorting={sorting}
        onSortingChange={setSorting}
      />

      {editProduct && (
        <EditProductModal
          open={!!editProduct}
          onOpenChange={(open) => !open && setEditProduct(null)}
          product={editProduct}
        />
      )}

      {toggleStatusProduct && (
        <ToggleStatusModal
          open={!!toggleStatusProduct}
          onOpenChange={(open) => !open && setToggleStatusProduct(null)}
          product={toggleStatusProduct}
        />
      )}

      {adjustStockProduct && (
        <AdjustProductStockModal
          open={!!adjustStockProduct}
          onOpenChange={(open) => !open && setAdjustStockProduct(null)}
          product={adjustStockProduct}
        />
      )}

      <MobileActionDrawer
        product={mobileActionProduct}
        isAdmin={isAdmin}
        onClose={() => setMobileActionProduct(null)}
        onViewDetail={openProductDetail}
        onEdit={(p) => {
          setMobileActionProduct(null);
          setEditProduct(p);
        }}
        onAdjustStock={(p) => {
          setMobileActionProduct(null);
          setAdjustStockProduct(p);
        }}
        onToggleStatus={(p) => {
          setMobileActionProduct(null);
          setToggleStatusProduct(p);
        }}
      />
    </section>
  );
}
