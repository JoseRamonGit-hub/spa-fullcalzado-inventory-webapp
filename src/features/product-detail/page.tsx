import { useEffect, useRef, useState } from "react";
import type { DateRange } from "react-day-picker";
import { ArrowLeft, PackageSearch, RotateCcw } from "lucide-react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { BusinessModuleTitle, useBusinessStore } from "@/features/business";
import { useExchangeRate } from "@/features/exchange-rates";
import {
  useProductDetail,
  EditProductModal,
  AdjustProductStockModal,
  ToggleStatusModal,
  MobileActionDrawer,
} from "@/features/inventory";
import { useCan } from "@/features/auth";
import { productHistoryColumns } from "./columns";
import { ProductDetailActions } from "./components/product-detail-actions";
import { ProductHistoryPeriodFilter } from "./components/product-history-period-filter";
import { ProductSummary, ProductSummarySkeleton } from "./components/product-summary";
import { useProductHistory } from "./hooks/use-product-history";
import { buildStockSeries } from "./product-detail-presentation";
import { getProductHistoryRange, type ProductHistoryPeriod } from "./product-history-filter";
import { Route } from "@/routes/_app/inventory_.$productId";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatCalendarDateForBackend } from "@/utils/formatters";

export function ProductDetailPage() {
  const { productId } = Route.useParams();
  const navigate = useNavigate({ from: "/inventory/$productId" });
  const router = useRouter();
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  const initialBusinessId = useRef(businessId);
  const canManageProducts = useCan("products.manage");
  const isMobile = useIsMobile();
  const [historyPeriod, setHistoryPeriod] = useState<ProductHistoryPeriod>("last-30-days");
  const [customHistoryRange, setCustomHistoryRange] = useState<DateRange>();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isAdjustStockOpen, setIsAdjustStockOpen] = useState(false);
  const [isToggleStatusOpen, setIsToggleStatusOpen] = useState(false);
  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const productQuery = useProductDetail(productId);
  const exchangeRateQuery = useExchangeRate();
  const customRange = customHistoryRange?.from
    ? {
        startDate: formatCalendarDateForBackend(customHistoryRange.from),
        endDate: customHistoryRange.to ? formatCalendarDateForBackend(customHistoryRange.to) : undefined,
      }
    : undefined;
  const historyRange = getProductHistoryRange(historyPeriod, customRange);
  const historyQuery = useProductHistory(productId, historyRange);

  useEffect(() => {
    if (initialBusinessId.current && businessId !== initialBusinessId.current) {
      navigate({ to: "/", replace: true });
    }
  }, [businessId, navigate]);

  useEffect(() => {
    if (!productQuery.isPending && !productQuery.isError && !productQuery.data) {
      navigate({ to: "/", replace: true });
    }
  }, [navigate, productQuery.data, productQuery.isError, productQuery.isPending]);

  const goBack = () => {
    if (router.history.canGoBack()) {
      router.history.back();
      return;
    }

    navigate({ to: "/inventory" });
  };
  const isPending = productQuery.isPending && !productQuery.data;
  const isBlockingError = productQuery.isError && !productQuery.data;
  const productSummary = productQuery.data ? (
    <ProductSummary
      detail={productQuery.data}
      exchangeRate={exchangeRateQuery}
      stockPoints={
        historyRange && (historyQuery.data?.length || historyQuery.isPending)
          ? buildStockSeries(historyQuery.data ?? [], productQuery.data.product.stock, historyRange)
          : null
      }
      isHistoryLoading={historyQuery.isPending}
      actions={
        canManageProducts ? (
          <ProductDetailActions
            product={productQuery.data.product}
            isMobile={isMobile}
            onEdit={() => setIsEditOpen(true)}
            onAdjustStock={() => setIsAdjustStockOpen(true)}
            onToggleStatus={() => setIsToggleStatusOpen(true)}
            onOpenMobileActions={() => setIsMobileActionsOpen(true)}
          />
        ) : null
      }
    />
  ) : null;

  return (
    <section className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-auto">
      <header className="bg-background sticky top-0 z-10 flex min-h-(--topbar-height) shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1 md:px-4">
        <Button variant="ghost" size="icon-sm" aria-label="Volver a la pantalla anterior" onClick={goBack}>
          <ArrowLeft aria-hidden="true" />
        </Button>
        <BusinessModuleTitle title={isMobile ? "Producto" : "Detalle del producto"} className="grow" />
        {productQuery.data ? (
          <ProductHistoryPeriodFilter
            period={historyPeriod}
            customRange={customHistoryRange}
            onPeriodChange={setHistoryPeriod}
            onCustomRangeChange={setCustomHistoryRange}
          />
        ) : null}
      </header>

      {isPending ? (
        <ProductSummarySkeleton />
      ) : isBlockingError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="flex max-w-sm flex-col items-center gap-3 text-center">
            <div className="bg-destructive/10 flex size-11 items-center justify-center rounded-xl">
              <PackageSearch className="text-destructive size-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-sm font-semibold">No pudimos cargar el detalle del producto</h2>
              <p className="text-muted-foreground text-xs">
                No fue posible consultar los datos necesarios. Inténtalo nuevamente.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                void productQuery.refetch();
                void exchangeRateQuery.refetch();
              }}
            >
              <RotateCcw aria-hidden="true" />
              Reintentar carga
            </Button>
          </div>
        </div>
      ) : productQuery.data ? (
        <>
          {productSummary}
          <section className="@container flex min-h-52 flex-1 flex-col" aria-label="Historial de movimientos">
            {!historyRange ? (
              <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center p-6 text-center text-sm">
                Elige un día o un rango en el calendario para consultar el historial.
              </div>
            ) : historyQuery.isError && !historyQuery.data ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <div>
                  <p className="text-sm font-medium">No pudimos cargar el historial del producto</p>
                  <p className="text-muted-foreground text-xs">
                    El resumen sigue disponible. Intenta cargar el historial nuevamente.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Reintentar historial"
                  onClick={() => void historyQuery.refetch()}
                >
                  <RotateCcw aria-hidden="true" />
                  Reintentar historial
                </Button>
              </div>
            ) : historyQuery.data?.length === 0 ? (
              <Empty className="gap-3">
                <EmptyDescription role="status">
                  {historyPeriod === "all"
                    ? "Este producto aún no tiene movimientos registrados."
                    : "No hay movimientos en el período seleccionado."}
                </EmptyDescription>
                {historyPeriod !== "all" ? (
                  <Button size="sm" variant="outline" onClick={() => setHistoryPeriod("all")}>
                    Ver todo el historial
                  </Button>
                ) : null}
              </Empty>
            ) : (
              <DataTable
                key={`${historyPeriod}-${historyRange.startDate ?? ""}-${historyRange.endDate ?? ""}-${historyRange.showAll}`}
                columns={productHistoryColumns}
                paginationNoun="movimientos"
                data={historyQuery.data ?? []}
                isLoading={historyQuery.isPending}
                getRowId={(row) => row.id}
                tableClassName="min-w-[760px] table-fixed"
                scrollAreaLabel="Historial del producto"
              />
            )}
          </section>
        </>
      ) : (
        <ProductSummarySkeleton />
      )}

      {canManageProducts && productQuery.data && isEditOpen ? (
        <EditProductModal open={isEditOpen} onOpenChange={setIsEditOpen} product={productQuery.data.product} />
      ) : null}

      {canManageProducts && productQuery.data && isToggleStatusOpen ? (
        <ToggleStatusModal
          open={isToggleStatusOpen}
          onOpenChange={setIsToggleStatusOpen}
          product={productQuery.data.product}
        />
      ) : null}

      {canManageProducts && productQuery.data && isAdjustStockOpen ? (
        <AdjustProductStockModal
          key={productQuery.data.product.id}
          open={isAdjustStockOpen}
          onOpenChange={setIsAdjustStockOpen}
          product={productQuery.data.product}
        />
      ) : null}

      {productQuery.data ? (
        <MobileActionDrawer
          product={isMobileActionsOpen ? productQuery.data.product : null}
          canManageProducts={canManageProducts}
          onClose={() => setIsMobileActionsOpen(false)}
          onEdit={() => {
            setIsMobileActionsOpen(false);
            setIsEditOpen(true);
          }}
          onAdjustStock={() => {
            setIsMobileActionsOpen(false);
            setIsAdjustStockOpen(true);
          }}
          onToggleStatus={() => {
            setIsMobileActionsOpen(false);
            setIsToggleStatusOpen(true);
          }}
          showViewDetail={false}
        />
      ) : null}
    </section>
  );
}
