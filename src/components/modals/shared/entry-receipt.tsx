import { ResponsiveModal } from "./responsive-modal";
import { EntryLines } from "./entry-lines";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/features/auth";
import type { InventoryEntryDetail, InventoryEntryReceipt } from "@/types";
import { formatDateTime } from "@/utils/formatters";

type EntryReceiptProps = {
  receipt: InventoryEntryReceipt | InventoryEntryDetail | undefined;
  onRetry?: () => void;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
};

export function EntryReceipt({ receipt, isOpen, onOpenChange, onRetry }: EntryReceiptProps) {
  const user = useAuthStore((state) => state.user);
  const legacy = receipt?.entry_id === null;
  const author =
    receipt &&
    ("author_name" in receipt ? receipt.author_name : user?.id === receipt.user_id ? user.fullname : receipt.user_id);

  return (
    <ResponsiveModal
      open={isOpen}
      onOpenChange={onOpenChange}
      title={legacy ? "Movimiento de entrada" : "Entrada registrada"}
      description="Detalle de la recepción de mercancía."
      headerSubtitle={
        receipt && (
          <span className="tabular-value">
            {formatDateTime(receipt.created_at)} · {author}
          </span>
        )
      }
      dialogClassName="sm:max-w-2xl"
      footer={<Button onClick={() => onOpenChange(false)}>Listo</Button>}
    >
      {onRetry ? (
        <div role="alert" className="flex items-center justify-between gap-2 text-sm">
          No pudimos cargar la entrada.
          <Button variant="outline" onClick={onRetry}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          {receipt ? (
            <p className="text-muted-foreground mb-3 text-xs break-all">
              {legacy ? `Movimiento ${receipt.lines[0].movement_id}` : `Entrada ${receipt.entry_id}`}
            </p>
          ) : (
            <div role="status" className="mb-3">
              <span className="sr-only">Cargando entrada…</span>
              <Skeleton className="h-4 w-56 max-w-full" />
            </div>
          )}
          {legacy && (
            <p className="mb-3 text-sm">
              Este movimiento no tiene un documento asociado. El código y la descripción corresponden al catálogo
              actual.
            </p>
          )}
          <EntryLines lines={receipt?.lines} />
        </>
      )}
    </ResponsiveModal>
  );
}
