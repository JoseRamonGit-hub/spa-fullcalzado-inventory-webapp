import type { RowData } from "@tanstack/react-table";
import { dataTableFeatures, type DataTableFeatures } from "@/types/table";
import {
  type ColumnDef,
  type ExpandedState,
  type OnChangeFn,
  type Row,
  type SortingState,
  type ColumnVisibilityState,
  useTable,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type TableDensity,
} from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { DataTablePagination } from "@/components/ui/data-table-pagination";
import { DataTableError } from "@/components/ui/data-table-error";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { PackageOpen } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const INTERACTIVE_ROW_TARGET_SELECTOR =
  "a, button, input, select, textarea, [role='button'], [role='link'], [role='menuitem'], [role='switch'], [contenteditable='true'], [tabindex]:not([tabindex='-1'])";

const columnAlignmentClasses = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

const EMPTY_COLUMN_VISIBILITY: ColumnVisibilityState = {};

function getMobileColumnVisibility<TData extends RowData>(
  columns: readonly ColumnDef<DataTableFeatures, TData>[],
): ColumnVisibilityState {
  const hidden: ColumnVisibilityState = {};
  for (const col of columns) {
    if (!col.meta?.hideOnMobile) continue;
    const colId =
      "id" in col && typeof col.id === "string"
        ? col.id
        : "accessorKey" in col && typeof col.accessorKey === "string"
          ? col.accessorKey
          : "";
    if (colId) hidden[colId] = false;
  }
  return hidden;
}

function isNestedInteractiveTarget(target: EventTarget | null, row: HTMLTableRowElement) {
  if (!(target instanceof Element)) return false;
  const interactiveTarget = target.closest(INTERACTIVE_ROW_TARGET_SELECTOR);
  return interactiveTarget !== null && interactiveTarget !== row && row.contains(interactiveTarget);
}

type DataTableProps<TData extends RowData> = {
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  emptyMessage?: string;
  onRowClick?: (row: TData) => void;
  getRowAriaLabel?: (row: TData) => string;
  meta?: object;
  isLoading?: boolean;
  getRowId?: (originalRow: TData, index: number) => string;
  getSubRows?: (row: TData) => TData[] | undefined;
  renderSubRow?: (row: Row<DataTableFeatures, TData>) => React.ReactNode;
  pageSize?: number;
  paginationNoun?: string;
  initialSorting?: SortingState;
  hidePagination?: boolean;
  autoExpandRowId?: string;
  expanded?: ExpandedState;
  onExpandedChange?: OnChangeFn<ExpandedState>;
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  getRowClassName?: (row: Row<DataTableFeatures, TData>, index: number) => string | undefined;
  tableClassName?: string;
  scrollAreaLabel?: string;
  emptyStateClassName?: string;
  scrollAreaHeader?: React.ReactNode;
  density?: Extract<TableDensity, "operational" | "compact">;
  skeletonRowCount?: number;
  errorState?: {
    title: string;
    onRetry: () => void | Promise<unknown>;
    isRetrying?: boolean;
  };
};

export function DataTable<TData extends RowData>({
  columns,
  data,
  emptyMessage = "No hay resultados.",
  onRowClick,
  getRowAriaLabel,
  meta,
  isLoading,
  getRowId,
  getSubRows,
  renderSubRow,
  pageSize = 20,
  paginationNoun,
  initialSorting = [],
  hidePagination,
  autoExpandRowId,
  expanded,
  onExpandedChange,
  sorting,
  onSortingChange,
  getRowClassName,
  tableClassName,
  scrollAreaLabel,
  emptyStateClassName,
  scrollAreaHeader,
  density = "operational",
  skeletonRowCount = 8,
  errorState,
}: DataTableProps<TData>) {
  const isMobile = useIsMobile();
  const tableId = useId();

  const columnVisibility = isMobile ? getMobileColumnVisibility(columns) : EMPTY_COLUMN_VISIBILITY;

  const [internalSorting, setInternalSorting] = useState<SortingState>(initialSorting);
  const [internalExpanded, setInternalExpanded] = useState<ExpandedState>({});
  const lastAutoExpandedRowIdRef = useRef<string | undefined>(undefined);

  const expandedState = expanded ?? internalExpanded;
  const handleExpandedChange = onExpandedChange ?? setInternalExpanded;
  const sortingState = sorting ?? internalSorting;
  const handleSortingChange = onSortingChange ?? setInternalSorting;

  const table = useTable({
    features: dataTableFeatures,
    data,
    columns,
    ...(renderSubRow ? { getRowCanExpand: () => true } : {}),
    ...(getSubRows ? { getSubRows, paginateExpandedRows: false } : {}),
    enableMultiSort: false,
    state: {
      columnVisibility,
      sorting: sortingState,
      ...(renderSubRow || getSubRows ? { expanded: expandedState } : {}),
    },
    initialState: { pagination: { pageIndex: 0, pageSize } },
    autoResetPageIndex: true,
    autoResetExpanded: false,
    onSortingChange: (updater) => {
      handleSortingChange(updater);
      table.firstPage();
    },
    ...(renderSubRow || getSubRows ? { onExpandedChange: handleExpandedChange } : {}),
    meta: meta as Record<string, unknown> | undefined,
    getRowId,
  });

  const pagination = table.state.pagination;

  useEffect(() => {
    if (!autoExpandRowId) {
      lastAutoExpandedRowIdRef.current = undefined;
      return;
    }

    if (lastAutoExpandedRowIdRef.current === autoExpandRowId) {
      return;
    }

    const targetIndex = data.findIndex((row, index) => {
      const rowId = getRowId ? getRowId(row, index) : String(index);
      return rowId === autoExpandRowId;
    });

    if (targetIndex === -1) {
      return;
    }

    handleExpandedChange((prev) =>
      prev === true ? { [autoExpandRowId]: true } : { ...prev, [autoExpandRowId]: true },
    );
    table.setPageIndex(Math.floor(targetIndex / pagination.pageSize));
    lastAutoExpandedRowIdRef.current = autoExpandRowId;
  }, [autoExpandRowId, data, getRowId, handleExpandedChange, pagination.pageSize, table]);

  const rows = table.getRowModel().rows;
  let parentIndex = -1;
  const visibleColumnCount = Math.max(1, table.getVisibleFlatColumns().length);
  const showPagination = !hidePagination && !isLoading && table.getPageCount() > 1;

  if (errorState) {
    return <DataTableError {...errorState} />;
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {isLoading ? (
        <span className="sr-only" role="status">
          Cargando datos…
        </span>
      ) : null}
      <ScrollShadow
        containerClassName="min-w-0 flex-1"
        className="custom-scrollbar overflow-auto"
        role={scrollAreaLabel ? "region" : undefined}
        aria-label={scrollAreaLabel}
        aria-busy={isLoading}
        tabIndex={scrollAreaLabel ? 0 : undefined}
      >
        {scrollAreaHeader ? <div className="bg-background sticky left-0 w-full">{scrollAreaHeader}</div> : null}
        <Table className={tableClassName} scrollShadow={false} density={density}>
          <TableHeader className="bg-muted/95 sticky top-0 z-[1]">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="border-border border-b bg-transparent hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const { align, className } = header.column.columnDef.meta ?? {};

                  return (
                    <TableHead
                      key={header.id}
                      className={cn(className, align && columnAlignmentClasses[align])}
                      aria-sort={
                        header.column.getCanSort()
                          ? header.column.getIsSorted() === "asc"
                            ? "ascending"
                            : header.column.getIsSorted() === "desc"
                              ? "descending"
                              : "none"
                          : undefined
                      }
                    >
                      {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columnCount={visibleColumnCount} rowCount={skeletonRowCount} density={density} />
            ) : rows.length ? (
              rows.map((row, index) => {
                if (!row.depth) parentIndex++;
                const rowLabel = getRowAriaLabel?.(row.original);
                const subRowId = `${tableId}-${row.id}-details`;
                const rowActionLabel =
                  renderSubRow && rowLabel
                    ? `${row.getIsExpanded() ? "Contraer" : "Expandir"} detalles de ${rowLabel}`
                    : rowLabel;

                return (
                  <Fragment key={row.id}>
                    <TableRow
                      tabIndex={onRowClick || renderSubRow ? 0 : undefined}
                      aria-label={onRowClick || renderSubRow ? rowActionLabel : undefined}
                      aria-expanded={renderSubRow ? row.getIsExpanded() : undefined}
                      aria-controls={renderSubRow && row.getIsExpanded() ? subRowId : undefined}
                      className={cn(
                        "border-border/40 hover:bg-table-hover border-b transition-colors",
                        !row.depth && parentIndex % 2 === 1 && "bg-table-stripe",
                        getSubRows && row.getCanExpand() && "cursor-pointer",
                        (onRowClick || renderSubRow) &&
                          "focus-visible:ring-ring/50 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
                        getRowClassName?.(row, index),
                      )}
                      onClick={(event) => {
                        // React propagates clicks from portals even when they render outside the row.
                        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
                        if (isNestedInteractiveTarget(event.target, event.currentTarget)) return;
                        if (renderSubRow || (getSubRows && row.getCanExpand())) row.toggleExpanded();
                        onRowClick?.(row.original);
                      }}
                      onKeyDown={(event) => {
                        if ((!onRowClick && !renderSubRow) || event.currentTarget !== event.target) return;
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        if (renderSubRow) row.toggleExpanded();
                        onRowClick?.(row.original);
                      }}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const { align, className } = cell.column.columnDef.meta ?? {};

                        return (
                          <TableCell
                            key={cell.id}
                            className={cn("overflow-hidden", className, align && columnAlignmentClasses[align])}
                          >
                            {<table.FlexRender cell={cell} />}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                    {renderSubRow && row.getIsExpanded() ? (
                      <TableRow className="hover:bg-transparent">
                        <TableCell id={subRowId} colSpan={row.getVisibleCells().length} className="p-0">
                          {renderSubRow(row)}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={visibleColumnCount}
                  className={cn(density === "compact" ? "h-32" : "h-56", "text-center", emptyStateClassName)}
                >
                  <div className="text-muted-foreground flex flex-col items-center gap-2" role="status">
                    <PackageOpen className="size-8 opacity-40" aria-hidden="true" />
                    <span className="text-sm">{emptyMessage}</span>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ScrollShadow>
      {showPagination && (
        <DataTablePagination
          noun={paginationNoun}
          table={table}
          pageIndex={pagination.pageIndex}
          pageSize={pagination.pageSize}
          totalRows={data.length}
          pageCount={table.getPageCount()}
          canPreviousPage={table.getCanPreviousPage()}
          canNextPage={table.getCanNextPage()}
        />
      )}
    </div>
  );
}
