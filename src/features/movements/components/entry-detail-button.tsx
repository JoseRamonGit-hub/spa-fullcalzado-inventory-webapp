import { useState } from "react";
import { FileText } from "lucide-react";
import { EntryReceipt } from "@/components/modals/shared/entry-receipt";
import { Button } from "@/components/ui/button";
import { useCan } from "@/features/auth";
import { useBusinessStore } from "@/features/business";
import type { InventoryMovementWithRelations } from "@/types";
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
  const { data, isError, refetch } = useInventoryEntry(businessId, movementId);
  return (
    <EntryReceipt
      receipt={isError ? undefined : data}
      isOpen
      onOpenChange={onOpenChange}
      onRetry={isError ? () => refetch() : undefined}
    />
  );
}
