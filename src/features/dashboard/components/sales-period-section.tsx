import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
  filterIconClassName,
  filterStateClassName,
  filterToggleGridClassName,
  filterToggleGridItemClassName,
  filterToggleItemClassName,
  filterTriggerClassName,
} from "@/components/ui/filter-control";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DashboardServiceError } from "@/services/dashboard-service";
import type { DashboardSalesPeriodPreset, DashboardSalesPeriodRequest, DashboardTopProductsRankMode } from "@/types";
import {
  formatCalendarDateForBackend,
  formatCalendarDateString,
  formatCalendarRangeLabel,
  formatDateForBackend,
  parseCalendarDate,
} from "@/utils/formatters";
import { useDashboardSalesPeriod, useDashboardTopProducts } from "../hooks/use-dashboard-metrics";
import { analyzeCustomSalesRange, SALES_PERIOD_OPTIONS, type DashboardSalesPeriodSelection } from "../sales-period";
import { SalesPeriodContent, SalesPeriodSkeleton } from "./sales-period-content";
import { TopProductsTable } from "./top-products-table";

type SalesPeriodSectionProps = {
  selection: DashboardSalesPeriodSelection;
  onSelectionChange: (selection: DashboardSalesPeriodSelection) => void;
};

export function SalesPeriodSection({ selection, onSelectionChange }: SalesPeriodSectionProps) {
  const navigate = useNavigate({ from: "/dashboard" });
  const [topRankBy, setTopRankBy] = useState<DashboardTopProductsRankMode>("units");
  const [isChoosingCustomRange, setIsChoosingCustomRange] = useState(false);
  const today = formatDateForBackend(new Date());
  const customAnalysis =
    selection.preset === "custom"
      ? analyzeCustomSalesRange(selection.customStartDate, selection.customEndDate, today)
      : null;
  const request: DashboardSalesPeriodRequest | null =
    selection.preset === "custom"
      ? customAnalysis?.isValid && selection.customStartDate && selection.customEndDate
        ? { preset: "custom", startDate: selection.customStartDate, endDate: selection.customEndDate }
        : null
      : { preset: selection.preset };
  const salesQuery = useDashboardSalesPeriod(request);
  const topProductsQuery = useDashboardTopProducts(request, topRankBy);

  return (
    <section className="flex min-h-0 flex-col" aria-labelledby="sales-period-title">
      <header className="flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="sales-period-title" className="font-heading text-base leading-tight font-semibold">
            Ventas por período
          </h2>
          <div className="text-muted-foreground flex max-w-[65ch] items-center gap-1 text-xs leading-[1.4]">
            <span>Ventas brutas del negocio activo</span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Qué incluyen las ventas brutas">
                  <Info aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-64 leading-relaxed">
                Importe facturado antes de descontar devoluciones ni financiamiento Cashea.
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex w-full flex-col items-stretch gap-2 md:w-auto md:items-end">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={isChoosingCustomRange ? "custom" : selection.preset}
            onValueChange={(value) => {
              if (!value) return;
              if (value === "custom") {
                setIsChoosingCustomRange(true);
                return;
              }

              setIsChoosingCustomRange(false);
              onSelectionChange({ ...selection, preset: value as DashboardSalesPeriodPreset });
            }}
            aria-label="Período de facturación"
            className={filterToggleGridClassName}
          >
            {SALES_PERIOD_OPTIONS.map((option) => (
              <ToggleGroupItem
                key={option.value}
                value={option.value}
                className={cn(filterToggleGridItemClassName, "max-md:h-9")}
              >
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {selection.preset === "custom" || isChoosingCustomRange ? (
            <CustomRangePicker
              selection={selection}
              today={today}
              onSelectionChange={(nextSelection) => {
                setIsChoosingCustomRange(false);
                onSelectionChange(nextSelection);
              }}
            />
          ) : null}
        </div>
      </header>
      <Separator />

      <div className="py-4">
        <div className="flex flex-col gap-3">
          {customAnalysis?.isValid && customAnalysis.warning ? (
            <Alert>
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>Rango extenso</AlertTitle>
              <AlertDescription>{customAnalysis.warning}</AlertDescription>
            </Alert>
          ) : null}
          {selection.preset === "custom" && !customAnalysis?.isValid ? (
            <Empty className="border py-6 md:py-6">
              <EmptyHeader>
                <EmptyTitle className="text-sm font-medium tracking-normal">
                  {!selection.customStartDate || !selection.customEndDate
                    ? "Elige un rango personalizado para consultar las ventas."
                    : (customAnalysis?.error ?? "Elige un rango personalizado.")}
                </EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-col gap-4">
              {salesQuery.isPending ? (
                <SalesPeriodSkeleton />
              ) : salesQuery.isError && !salesQuery.data ? (
                <DashboardQueryError
                  error={salesQuery.error}
                  subject="las ventas del período"
                  isRetrying={salesQuery.isFetching}
                  onRetry={() => salesQuery.refetch()}
                />
              ) : (
                <div className="flex flex-col gap-3" aria-busy={salesQuery.isFetching}>
                  {salesQuery.isError ? (
                    <DashboardQueryError
                      error={salesQuery.error}
                      subject="las ventas del período"
                      mode="refresh"
                      isRetrying={salesQuery.isFetching}
                      onRetry={() => salesQuery.refetch()}
                    />
                  ) : null}
                  <SalesPeriodContent
                    data={salesQuery.data}
                    isRefreshing={salesQuery.isFetching}
                    showBucketComparison={customAnalysis?.isValid ? customAnalysis.granularity !== "month" : true}
                  />
                </div>
              )}
              <Separator />
              <TopProductsSection
                rankBy={topRankBy}
                onRankByChange={setTopRankBy}
                query={topProductsQuery}
                onProductClick={(productId) => navigate({ to: "/inventory/$productId", params: { productId } })}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type TopProductsSectionProps = {
  rankBy: DashboardTopProductsRankMode;
  onRankByChange: (rankBy: DashboardTopProductsRankMode) => void;
  query: ReturnType<typeof useDashboardTopProducts>;
  onProductClick: (productId: string) => void;
};

function TopProductsSection({ rankBy, onRankByChange, query, onProductClick }: TopProductsSectionProps) {
  return (
    <section className="flex min-h-0 flex-col gap-3" aria-labelledby="top-products-title" aria-busy={query.isFetching}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h3 id="top-products-title" className="font-heading text-base leading-tight font-semibold">
            Productos más vendidos
          </h3>
          <p className="text-muted-foreground max-w-[65ch] text-xs leading-[1.4]">
            {rankBy === "units"
              ? "Ordenados de mayor a menor por unidades vendidas."
              : "Ordenados de mayor a menor por ventas brutas en USD."}
          </p>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={rankBy}
          onValueChange={(value) => value && onRankByChange(value as DashboardTopProductsRankMode)}
          aria-label="Ordenar productos por"
        >
          <ToggleGroupItem value="units" className={cn("h-9 md:h-8", filterToggleItemClassName)}>
            Unidades
          </ToggleGroupItem>
          <ToggleGroupItem value="gross_usd" className={cn("h-9 md:h-8", filterToggleItemClassName)}>
            USD bruto
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {query.isFetching && !query.isPending && !query.isError ? (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs leading-[1.4]" role="status">
          <RefreshCw className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Actualizando productos…
        </p>
      ) : null}
      {query.isError && !query.data ? (
        <DashboardQueryError
          error={query.error}
          subject="los productos más vendidos"
          isRetrying={query.isFetching}
          onRetry={() => query.refetch()}
        />
      ) : (
        <>
          {query.isError ? (
            <DashboardQueryError
              error={query.error}
              subject="los productos más vendidos"
              mode="refresh"
              isRetrying={query.isFetching}
              onRetry={() => query.refetch()}
            />
          ) : null}
          <TopProductsTable
            products={query.data ?? []}
            isLoading={query.isPending}
            rankBy={rankBy}
            onProductClick={(product) => onProductClick(product.productId)}
          />
        </>
      )}
    </section>
  );
}

type DashboardQueryErrorProps = {
  error: unknown;
  subject: string;
  mode?: "load" | "refresh";
  isRetrying: boolean;
  onRetry: () => void | Promise<unknown>;
};

function DashboardQueryError({ error, subject, mode = "load", isRetrying, onRetry }: DashboardQueryErrorProps) {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const kind = error instanceof DashboardServiceError ? error.kind : isOffline ? "network" : "unexpected";
  const title =
    mode === "refresh"
      ? `No se pudieron actualizar ${subject}`
      : kind === "network"
        ? `Sin conexión para cargar ${subject}`
        : kind === "access"
          ? `No tienes acceso a ${subject}`
          : kind === "invalid-response"
            ? `No pudimos validar ${subject}`
            : `No se pudieron cargar ${subject}`;
  const description =
    mode === "refresh"
      ? "Los datos anteriores siguen visibles. Reintenta para obtener la información más reciente."
      : kind === "network"
        ? "Revisa tu conexión. Podrás reintentar cuando vuelvas a estar en línea."
        : kind === "access"
          ? "Tu usuario no tiene permiso para consultar esta información."
          : kind === "invalid-response"
            ? "El servidor devolvió información incompleta. Reintenta para solicitarla de nuevo."
            : "Verifica la conexión e inténtalo de nuevo.";

  return (
    <Alert variant="destructive">
      <TriangleAlert aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{description}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={isRetrying || isOffline}
          aria-busy={isRetrying}
          onClick={() => void onRetry()}
        >
          <RefreshCw
            data-icon="inline-start"
            className={cn(isRetrying && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
          {isRetrying ? "Reintentando…" : "Reintentar"}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function CustomRangePicker({ selection, today, onSelectionChange }: SalesPeriodSectionProps & { today: string }) {
  const trigger = (
    <Button
      variant="outline"
      size="sm"
      className={cn(
        "w-full justify-start md:w-auto",
        filterTriggerClassName,
        filterStateClassName(Boolean(selection.customStartDate && selection.customEndDate)),
      )}
    >
      <CalendarDays
        data-icon="inline-start"
        aria-hidden="true"
        className={filterIconClassName(Boolean(selection.customStartDate && selection.customEndDate))}
      />
      {formatCalendarRangeLabel(selection.customStartDate, selection.customEndDate)}
    </Button>
  );

  return (
    <DateRangePicker
      title="Período personalizado"
      trigger={trigger}
      today={today}
      selected={{
        from: parseCalendarDate(selection.customStartDate),
        to: parseCalendarDate(selection.customEndDate),
      }}
      review={(range) => {
        const analysis = analyzeCustomSalesRange(
          formatCalendarDateForBackend(range?.from) || undefined,
          formatCalendarDateForBackend(range?.to) || undefined,
          today,
        );
        return { valid: analysis.isValid, summary: <DraftRangeSummary range={range} analysis={analysis} /> };
      }}
      onApply={({ from, to }) =>
        onSelectionChange({
          preset: "custom",
          customStartDate: formatCalendarDateForBackend(from),
          customEndDate: formatCalendarDateForBackend(to),
        })
      }
    />
  );
}

function DraftRangeSummary({
  range,
  analysis,
}: {
  range: DateRange | undefined;
  analysis: ReturnType<typeof analyzeCustomSalesRange>;
}) {
  if (!analysis.isValid && !(range?.from && range?.to)) return null;

  return (
    <div className="flex min-w-0 flex-col gap-0.5 text-left text-xs" aria-live="polite">
      {analysis.isValid ? (
        <>
          <p className="text-foreground font-medium">
            {analysis.durationDays === 1 ? "1 día seleccionado" : `${analysis.durationDays} días seleccionados`}
          </p>
          <p className="text-muted-foreground">
            Compararemos con {formatCalendarDateString(analysis.comparisonStart)} –{" "}
            {formatCalendarDateString(analysis.comparisonEnd)}.
          </p>
        </>
      ) : range?.from && range?.to ? (
        <p className="text-destructive">{analysis.error}</p>
      ) : null}
    </div>
  );
}
