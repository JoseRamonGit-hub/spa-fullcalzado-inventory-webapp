import { Badge } from "@/components/ui/badge";
import type { BatchItem } from "../batch-item";

export function BatchActionBadge({ item }: { item: BatchItem }) {
  return (
    <Badge variant="outline" className="px-1.5 py-0.5 text-[11px]">
      {item.kind === "new" ? "Nuevo" : item.catalogEdit ? "Reponer y editar" : "Reposición"}
    </Badge>
  );
}
