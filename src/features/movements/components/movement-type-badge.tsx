import { IterationCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getMovementTypeInfo, type MovementTypeSource } from "../movement-presentation";

type MovementTypeBadgeProps = {
  movement: MovementTypeSource;
  labelBy: "direction" | "reason";
};

export function MovementTypeBadge({ movement, labelBy }: MovementTypeBadgeProps) {
  const { variant, title, label, reason, showReturnIcon } = getMovementTypeInfo(movement);

  return (
    <Badge variant={variant} title={title}>
      {showReturnIcon ? <IterationCcw aria-hidden="true" /> : null}
      {labelBy === "reason" ? (reason ?? label) : label}
    </Badge>
  );
}
