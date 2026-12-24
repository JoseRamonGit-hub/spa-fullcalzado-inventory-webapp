import { useState } from "react";
import { FileText } from "lucide-react";
import { EntryLines } from "@/components/modals/shared/entry-lines";
import { ResponsiveModal } from "@/components/modals/shared/responsive-modal";
import { Button } from "@/components/ui/button";
import { useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { InventoryMovementWithRelations } from "@/types";
import { formatDateTime } from "@/utils/formatters";
import { useInventoryEntry } from "../hooks/use-movement-queries";

export function EntryDetailButton({ movement }: { movement: InventoryMovementWithRelations }) {
  const [open, setOpen] = useState(false);
  const canRead = useCan("operations.use");
  const businessId = useBusinessStore((state) => state.activeBusinessId);
  if (!canRead || businessId !== movement.business_id) return null;

  return (
    <>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={`Ver entrada de ${movement.products.code}`}
        title="Ver entrada"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FileText />
      </Button>
      {open && <EntryDetail businessId={businessId} movementId={movement.id} onOpenChange={setOpen} />}
    </>
  );
}

function EntryDetail({
  businessId,
  movementId,
  onOpenChange,
}: {
  businessId: string;
  movementId: string;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isPending, isError, refetch } = useInventoryEntry(businessId, movementId);
  return (
    <ResponsiveModal
      open
      onOpenChange={onOpenChange}
      title={data?.entry_id === null ? "Movimiento de entrada" : "Entrada de inventario"}
      description="Detalle de la recepción de mercancía."
      headerSubtitle={
        data && (
          <span className="tabular-value">
            {formatDateTime(data.created_at)} · {data.author_name}
          </span>
        )
      }
      dialogClassName="sm:max-w-2xl"
      footer={<Button onClick={() => onOpenChange(false)}>Listo</Button>}
    >
      {isPending && <p role="status">Cargando entrada…</p>}
      {isError && (
        <div role="alert" className="flex items-center justify-between gap-2 text-sm">
          No pudimos cargar la entrada.
          <Button variant="outline" onClick={() => refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {data && (
        <>
          <p className="text-muted-foreground mb-3 text-xs break-all">
            {data.entry_id === null ? `Movimiento ${movementId}` : `Entrada ${data.entry_id}`}
          </p>
          {data.entry_id === null && (
            <p className="mb-3 text-sm">
              Este movimiento no tiene un documento asociado. El código y la descripción corresponden al catálogo
              actual.
            </p>
          )}
          <EntryLines lines={data.lines} />
        </>
      )}
    </ResponsiveModal>
  );
}
