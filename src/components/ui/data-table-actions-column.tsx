import type { RowData } from "@tanstack/react-table";
import type { DataTableFeatures } from "@/types/table";
import type { ColumnDef, Row } from "@tanstack/react-table";
import type { ReactNode } from "react";

export function narrowActionsColumn<TData extends RowData, TMeta>(
  renderActions: (data: TData, meta: TMeta, row: Row<DataTableFeatures, TData>) => ReactNode,
): ColumnDef<DataTableFeatures, TData> {
  return {
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
    meta: { className: "w-10" },
    cell: ({ row, table }) => {
      const meta = table.options.meta as TMeta | undefined;
      return meta ? renderActions(row.original, meta, row) : null;
    },
  };
}
