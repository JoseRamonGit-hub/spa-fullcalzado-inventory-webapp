import { useRef, useState } from "react";
import { useProducts } from "./hooks/use-product-queries";
import { useProductSearch } from "./hooks/use-product-search";
import { Topbar } from "./components/topbar";
import { DataTable } from "@/components/ui/data-table";
import { getColumns, type InventoryTableMeta } from "./columns";
import { EditProductModal } from "./components/edit-product-modal";
import { AdjustProductStockModal } from "./components/adjust-product-stock-modal";
import { ToggleStatusModal } from "./components/toggle-status-modal";
import { MobileActionDrawer } from "./components/mobile-action-drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CalendarDateRange, Product } from "@/types";
import { getSingleCalendarDate } from "@/utils/formatters";
import { useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import { useExchangeRate } from "@/features/exchange-rates";
import { Route } from "@/routes/_app/inventory";
import { useNavigate } from "@tanstack/react-router";
import type { SortingState } from "@tanstack/react-table";
import { InventoryAlertContext } from "./components/inventory-alert-context";

export function InventoryPage() {
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const canManageProducts = useCan("products.manage");
  return <BusinessInventory key={`${businessId}-${canManageProducts}`} canManageProducts={canManageProducts} />;
}

function BusinessInventory({ canManageProducts }: { canManageProducts: boolean }) {
  const { from, to, status } = Route.useSearch();
  const effectiveRange: CalendarDateRange = status ? {} : { from, to };
  const hasDateFilter = Boolean(effectiveRange.from || effectiveRange.to);
  const isSingleDay = Boolean(getSingleCalendarDate(effectiveRange));
  const navigate = useNavigate({ from: "/inventory" });
  const stockStatusFilterRef = useRef<HTMLSelectElement>(null);

  const setRange = (nextRange: CalendarDateRange) => {
    navigate({ search: (prev) => ({ ...prev, from: nextRange.from, to: nextRange.to }) });
  };

  const {
    data: products,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useProducts({
    range: effectiveRange,
    stockStatus: status,
  });
  const { data: exchangeRateData, isLoading: isExchangeRateLoading, isError: isExchangeRateError } = useExchangeRate();
  const isMobile = useIsMobile();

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

  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [adjustStockProduct, setAdjustStockProduct] = useState<Product | null>(null);
  const [toggleStatusProduct, setToggleStatusProduct] = useState<Product | null>(null);
  const [mobileActionProduct, setMobileActionProduct] = useState<Product | null>(null);

  const handleRowClick = (product: Product) => {
    if (isMobile) {
      setMobileActionProduct(product);
      return;
    }

    navigate({ to: "/inventory/$productId", params: { productId: product.id } });
  };

  const openProductDetail = (product: Product) => {
    setMobileActionProduct(null);
    navigate({ to: "/inventory/$productId", params: { productId: product.id } });
  };

  const tableMeta: InventoryTableMeta = {
    onEdit: setEditProduct,
    onAdjustStock: setAdjustStockProduct,
    onToggleStatus: setToggleStatusProduct,
  };

  const columns = getColumns({
    exchangeRate: exchangeRateData?.rate,
    isExchangeRateLoading,
    isExchangeRateError,
    canManageProducts,
    showStagnantDays: status === "stagnant",
  });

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
        paginationNoun="productos"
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

      {canManageProducts && editProduct && (
        <EditProductModal
          open={!!editProduct}
          onOpenChange={(open) => !open && setEditProduct(null)}
          product={editProduct}
        />
      )}

      {canManageProducts && toggleStatusProduct && (
        <ToggleStatusModal
          open={!!toggleStatusProduct}
          onOpenChange={(open) => !open && setToggleStatusProduct(null)}
          product={toggleStatusProduct}
        />
      )}

      {canManageProducts && adjustStockProduct && (
        <AdjustProductStockModal
          open={!!adjustStockProduct}
          onOpenChange={(open) => !open && setAdjustStockProduct(null)}
          product={adjustStockProduct}
        />
      )}

      <MobileActionDrawer
        product={mobileActionProduct}
        canManageProducts={canManageProducts}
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
