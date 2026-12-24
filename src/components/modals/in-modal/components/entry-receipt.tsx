import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { EntryLines } from "@/components/modals/shared/entry-lines";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth";
import type { InventoryEntryReceipt } from "@/types";
import { formatDateTime } from "@/utils/formatters";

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
      <EntryLines lines={receipt.lines} />
    </ResponsiveModal>
  );
}
