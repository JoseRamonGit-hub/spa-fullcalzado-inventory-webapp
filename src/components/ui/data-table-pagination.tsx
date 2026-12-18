import type { RowData } from "@tanstack/react-table";
import type { DataTableFeatures } from "@/types/table";
import type { Table } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DataTableFooter } from "@/components/ui/data-table-footer";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

type DataTablePaginationProps<TData extends RowData> = {
  table: Table<DataTableFeatures, TData>;
  pageIndex: number;
  pageSize: number;
  totalRows: number;
  pageCount: number;
  canPreviousPage: boolean;
  canNextPage: boolean;
  noun?: string;
  pageSizeOptions?: number[];
};

export function DataTablePagination<TData extends RowData>({
  table,
  pageIndex,
  pageSize,
  totalRows,
  pageCount,
  canPreviousPage,
  canNextPage,
  noun,
  pageSizeOptions = [20, 50, 100],
}: DataTablePaginationProps<TData>) {
  if (pageCount <= 1 && totalRows <= Math.min(...pageSizeOptions)) return null;

  const sizeLabel = noun ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)} por página` : "Filas por página";
  const from = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const to = Math.min((pageIndex + 1) * pageSize, totalRows);

  return (
    <DataTableFooter className={pageCount <= 1 ? "hidden sm:flex" : undefined} aria-label="Paginación de la tabla">
      <p className="text-muted-foreground" aria-live="polite">
        <span className="tabular-value">{from}</span>–<span className="tabular-value">{to}</span> de{" "}
        <span className="tabular-value">{totalRows}</span>
        {noun && ` ${noun}`}
      </p>

      <div className="flex items-center gap-1.5 md:gap-3">
        {/* Page size selector */}
        <div className="hidden items-center gap-1.5 sm:flex">
          <span className="text-muted-foreground text-xs">{sizeLabel}</span>
          <NativeSelect
            size="sm"
            className="py-0 pr-7 pl-2 text-xs"
            value={pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
            aria-label={sizeLabel}
          >
            {pageSizeOptions.map((size) => (
              <NativeSelectOption key={size} value={size}>
                {size}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        {/* Page indicator */}
        <span className="text-muted-foreground text-xs" aria-current="page">
          Página <span className="tabular-value">{pageIndex + 1}</span> de{" "}
          <span className="tabular-value">{pageCount || 1}</span>
        </span>

        {/* Navigation buttons */}
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            onClick={() => table.firstPage()}
            disabled={!canPreviousPage}
            aria-label="Primera página"
          >
            <ChevronsLeft data-icon="inline-start" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => table.previousPage()}
            disabled={!canPreviousPage}
            aria-label="Página anterior"
          >
            <ChevronLeft data-icon="inline-start" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => table.nextPage()}
            disabled={!canNextPage}
            aria-label="Página siguiente"
          >
            <ChevronRight data-icon="inline-start" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            onClick={() => table.lastPage()}
            disabled={!canNextPage}
            aria-label="Última página"
          >
            <ChevronsRight data-icon="inline-start" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </DataTableFooter>
  );
}
