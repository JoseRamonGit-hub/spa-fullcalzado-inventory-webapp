import { ModalProductIdentity } from "./modal-ui";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { Table, TableHeader, TableBody, TableHead, TableCell, TableRow } from "@/components/ui/table";
import type { InventoryEntryDetail } from "@/types";
import { formatCurrencyUSD } from "@/utils/formatters";

export function EntryLines({ lines }: { lines: InventoryEntryDetail["lines"] | undefined }) {
  return (
    <Table density="compact" scrollAreaLabel="Productos recibidos">
      <TableHeader>
        <TableRow>
          <TableHead>Producto</TableHead>
          <TableHead className="text-right">Cantidad</TableHead>
          <TableHead className="text-right">Precio USD</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines?.map((line) => (
          <TableRow key={line.movement_id}>
            <TableCell className="whitespace-normal">
              <ModalProductIdentity code={line.code} description={line.description} />
            </TableCell>
            <TableCell className="tabular-value text-right">{line.quantity}</TableCell>
            <TableCell className="tabular-value text-right">
              {line.price_usd == null ? "—" : formatCurrencyUSD(line.price_usd)}
            </TableCell>
          </TableRow>
        )) ?? <TableSkeleton columnCount={3} rowCount={2} density="compact" />}
      </TableBody>
    </Table>
  );
}
