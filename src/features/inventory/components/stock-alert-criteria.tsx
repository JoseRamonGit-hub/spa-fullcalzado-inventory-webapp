import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ProductStockAlertType } from "@/types";
import { stockAlertCriteria } from "../stock-alerts";

export function StockAlertCriteria({ status }: { status?: ProductStockAlertType }) {
  const criteria = status ? [stockAlertCriteria[status]] : Object.values(stockAlertCriteria);
  const label = status ? `Ver criterio del filtro ${stockAlertCriteria[status].title}` : "Ver criterios de alertas";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={label}>
          <Info aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="grid gap-3 text-xs leading-relaxed">
        {criteria.map(({ title, definition }) => (
          <div key={title}>
            <p className="font-semibold">{title}</p>
            <p className="text-muted-foreground">{definition}</p>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
