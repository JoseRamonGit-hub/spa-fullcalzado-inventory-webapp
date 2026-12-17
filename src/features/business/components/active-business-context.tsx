import { useActiveBusiness, useBusinesses } from "@/features/business/hooks/use-business-queries";
import { getBusinessDotStyle, getBusinessTheme } from "@/features/business/utils/business-theme";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { cn } from "@/lib/utils";

export function ActiveBusinessContext({ className, businessId }: { className?: string; businessId?: string | null }) {
  const activeBusiness = useActiveBusiness();
  const { data: businesses = [] } = useBusinesses();
  const business = businessId ? businesses.find((item) => item.id === businessId) : activeBusiness;

  if (!business) return null;

  const theme = getBusinessTheme(business);

  return (
    <div className={cn("text-muted-foreground flex min-w-0 items-center gap-1.5 text-[11px]", className)}>
      <span className="size-1.5 shrink-0 rounded-full" style={getBusinessDotStyle(theme)} aria-hidden="true" />
      <span className="shrink-0">Operando en</span>
      <OverflowTooltip className="text-foreground font-semibold">{business.name}</OverflowTooltip>
    </div>
  );
}
