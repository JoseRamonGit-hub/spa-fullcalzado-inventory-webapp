import type { DataTableFeatures } from "@/types/table";
import { createColumnHelper } from "@tanstack/react-table";
import type { InventoryProduct, Product } from "@/types";
import { Badge } from "@/components/ui/badge";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import { ProductMaintenanceActions } from "@/features/inventory/components/product-maintenance-actions";
import { cn } from "@/lib/utils";
import { formatProductStagnantDays } from "@/features/inventory/product-stagnation";

const columnHelper = createColumnHelper<DataTableFeatures, InventoryProduct>();

export type InventoryTableMeta = {
  onEdit: (product: Product) => void;
  onAdjustStock: (product: Product) => void;
  onToggleStatus: (product: Product) => void;
};

type PriceBsCellProps = {
  priceUsd: number;
  exchangeRate?: number;
  isExchangeRateLoading: boolean;
  isExchangeRateError: boolean;
};

type InventoryColumnsOptions = {
  exchangeRate?: number;
  isExchangeRateLoading: boolean;
  isExchangeRateError: boolean;
  canManageProducts: boolean;
  showStagnantDays: boolean;
};

function renderPriceBsCell({ priceUsd, exchangeRate, isExchangeRateLoading, isExchangeRateError }: PriceBsCellProps) {
  if (isExchangeRateLoading) {
    return (
      <div className="text-muted-foreground" aria-label="Consultando tasa de cambio">
        …
      </div>
    );
  }

  if (isExchangeRateError) {
    return (
      <div className="text-warning font-medium" title="No se pudo consultar la tasa de cambio">
        No disponible
      </div>
    );
  }

  if (!exchangeRate) {
    return <div className="text-warning font-medium">Sin tasa</div>;
  }

  const priceBs = priceUsd * exchangeRate;

  return <div className="data-value text-muted-foreground">{formatCurrencyVES(priceBs)}</div>;
}

export function getColumns({
  exchangeRate,
  isExchangeRateLoading,
  isExchangeRateError,
  canManageProducts,
  showStagnantDays,
}: InventoryColumnsOptions) {
  const columns = columnHelper.columns([
    columnHelper.accessor("code", {
      enableSorting: true,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Código" />,
      cell: ({ getValue }) => <span className="product-code uppercase">{getValue()}</span>,
    }),
    columnHelper.accessor("description", {
      enableSorting: true,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Descripción" />,
      cell: ({ getValue }) => <OverflowTooltip className="max-w-table-row">{getValue()}</OverflowTooltip>,
    }),
    columnHelper.accessor("stock", {
      enableSorting: true,
      meta: { align: "right" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Stock" />,
      cell: ({ getValue }) => (
        <span
          className={cn(
            "tabular-value font-medium",
            getValue() === 0 ? "text-destructive" : getValue() <= 3 ? "text-warning" : "text-foreground",
          )}
        >
          {getValue()}
        </span>
      ),
    }),
    columnHelper.accessor("price_usd", {
      enableSorting: true,
      meta: { align: "right" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="USD" />,
      cell: ({ getValue }) => <span className="data-value font-medium">{formatCurrencyUSD(getValue())}</span>,
    }),
    columnHelper.accessor((row) => row.price_usd, {
      id: "price_ves",
      enableSorting: true,
      meta: { align: "right" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Bs." />,
      cell: ({ row }) =>
        renderPriceBsCell({
          priceUsd: row.original.price_usd,
          exchangeRate,
          isExchangeRateLoading,
          isExchangeRateError,
        }),
    }),
    columnHelper.accessor("active", {
      enableSorting: true,
      meta: { align: "center" },
      header: ({ column }) => <DataTableColumnHeader column={column} title="Estado" />,
      cell: ({ getValue }) => (
        <Badge variant={getValue() ? "success" : "destructive"}>{getValue() ? "Activo" : "Inactivo"}</Badge>
      ),
    }),
  ]);

  if (showStagnantDays) {
    columns.splice(
      3,
      0,
      columnHelper.accessor("stagnantDays", {
        enableSorting: true,
        meta: { align: "right", className: "bg-warning/10 text-warning-foreground" },
        header: ({ column }) => <DataTableColumnHeader column={column} title="Sin salida" />,
        cell: ({ getValue }) => (
          <span className="tabular-value font-semibold">{formatProductStagnantDays(getValue())}</span>
        ),
      }),
    );
  }

  if (canManageProducts) {
    columns.push(
      columnHelper.display({
        id: "actions",
        header: () => <div className="text-center">Acciones</div>,
        meta: { hideOnMobile: true },
        cell: ({ row, table }) => {
          const product = row.original;
          const meta = table.options.meta as InventoryTableMeta;

          return (
            <div className="flex justify-center">
              <ProductMaintenanceActions
                product={product}
                onEdit={meta.onEdit}
                onAdjustStock={meta.onAdjustStock}
                onToggleStatus={meta.onToggleStatus}
              />
            </div>
          );
        },
      }),
    );
  }

  return columns;
}
