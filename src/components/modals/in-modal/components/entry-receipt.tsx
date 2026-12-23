import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { ModalProductIdentity } from "@/components/modals/shared/modal-ui";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableHead, TableCell, TableRow } from "@/components/ui/table";
import { useAuthStore } from "@/features/auth";
import type { InventoryEntryReceipt } from "@/types";
import { formatCurrencyUSD, formatDateTime } from "@/utils/formatters";

type EntryReceiptProps = {
  receipt: InventoryEntryReceipt;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
};

export function EntryReceipt({ receipt, isOpen, onOpenChange }: EntryReceiptProps) {
  const user = useAuthStore((state) => state.user);
  return (
    <ResponsiveModal
      open={isOpen}
      onOpenChange={onOpenChange}
      title="Entrada registrada"
      description="Productos recibidos y precios aplicados al confirmar."
      headerSubtitle={
        <span className="tabular-value">
          {formatDateTime(receipt.created_at)} · {user?.id === receipt.user_id ? user.fullname : receipt.user_id}
        </span>
      }
      dialogClassName="sm:max-w-2xl"
      footer={<Button onClick={() => onOpenChange(false)}>Listo</Button>}
    >
      <p className="text-muted-foreground mb-3 text-xs break-all">Entrada {receipt.entry_id}</p>
      <Table density="compact" scrollAreaLabel="Productos recibidos">
        <TableHeader>
          <TableRow>
            <TableHead>Producto</TableHead>
            <TableHead className="text-right">Cantidad</TableHead>
            <TableHead className="text-right">Precio USD</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {receipt.lines.map((line) => (
            <TableRow key={line.movement_id}>
              <TableCell className="whitespace-normal">
                <ModalProductIdentity code={line.code} description={line.description} />
              </TableCell>
              <TableCell className="tabular-value text-right">{line.quantity}</TableCell>
              <TableCell className="tabular-value text-right">{formatCurrencyUSD(line.price_usd)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ResponsiveModal>
  );
}
