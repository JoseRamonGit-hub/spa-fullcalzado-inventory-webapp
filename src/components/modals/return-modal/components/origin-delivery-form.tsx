import { useState } from "react";
import { Plus, RefreshCw, Unlink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { deliveryKindLabels } from "@/features/returns";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";
import type { ReturnableDelivery, ReturnDeliveryOrigin } from "@/types";
import { formatCalendarDateString, formatCurrencyUSD } from "@/utils/formatters";
import { formatDocumentProductDescription } from "@/utils/document-product";
import { convertUsdToVes } from "@/utils/money";
import type { PendingReturnItem } from "../types";

type OriginDeliveryFormProps = {
  origin: ReturnDeliveryOrigin;
  deliveries: readonly ReturnableDelivery[];
  isLoading: boolean;
  isError: boolean;
  isFetching: boolean;
  onRetry: () => void;
  exchangeRate: ModalExchangeRate;
  stagedQuantitiesByOriginId: ReadonlyMap<string, number>;
  onAddItem: (item: Omit<PendingReturnItem, "tempId" | "totalUsd" | "totalVes">) => void;
  onDetachOrigin: () => void;
};

export function OriginDeliveryForm({
  origin,
  deliveries,
  isLoading,
  isError,
  isFetching,
  onRetry,
  exchangeRate,
  stagedQuantitiesByOriginId,
  onAddItem,
  onDetachOrigin,
}: OriginDeliveryFormProps) {
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const originLabel = deliveryKindLabels[origin.kind];
  const formattedDate = formatCalendarDateString(origin.date);

  const handleQuantityChange = (deliveryId: string, rawValue: string) => {
    if (rawValue === "" || /^\d+$/.test(rawValue)) {
      setQuantities((prev) => ({ ...prev, [deliveryId]: rawValue }));
    }
  };

  const handleAddDelivery = (delivery: ReturnableDelivery, remainingQty: number) => {
    if (!exchangeRate.isReady || remainingQty <= 0) return;
    const raw = quantities[delivery.id] ?? "1";
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > remainingQty) return;

    onAddItem({
      productId: delivery.product_id,
      code: delivery.product_code,
      description: delivery.product_description,
      quantity: parsed,
      priceUsd: delivery.price_usd,
      priceVes: convertUsdToVes(delivery.price_usd, exchangeRate.value),
      originTransactionId: delivery.id,
      originDeliveryKind: delivery.delivery_kind,
    });

    setQuantities((prev) => {
      if (!(delivery.id in prev)) return prev;
      const next = { ...prev };
      delete next[delivery.id];
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="bg-muted/35 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs">
        <span className="text-foreground font-medium">
          Origen: {originLabel}
          {formattedDate ? ` del ${formattedDate}` : ""}
        </span>
        <Button type="button" variant="ghost" size="xs" className="h-6 gap-1 px-2 text-xs" onClick={onDetachOrigin}>
          <Unlink className="size-3" aria-hidden="true" />
          Devolución independiente
        </Button>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground py-3 text-center text-xs">Cargando entregas disponibles...</p>
      ) : isError ? (
        <div
          role="alert"
          className="bg-muted/20 flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
        >
          <span className="text-muted-foreground">No pudimos cargar los productos de la entrega de origen.</span>
          <Button type="button" variant="outline" size="xs" disabled={isFetching} onClick={onRetry}>
            <RefreshCw className="size-3" aria-hidden="true" />
            Reintentar
          </Button>
        </div>
      ) : deliveries.length === 0 ? (
        <p className="text-muted-foreground py-3 text-center text-xs">
          No se encontraron renglones entregados para este origen.
        </p>
      ) : (
        <ul
          aria-label="Productos entregados en el origen"
          className="custom-scrollbar divide-border max-h-40 divide-y overflow-y-auto rounded-md border"
        >
          {deliveries.map((delivery) => {
            const stagedQty = stagedQuantitiesByOriginId.get(delivery.id) ?? 0;
            const remainingQty = Math.max(delivery.available_quantity - stagedQty, 0);
            const rawQty = quantities[delivery.id] ?? "1";
            const parsedQty = Number.parseInt(rawQty, 10);
            const isValidQty = Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= remainingQty;
            const description = formatDocumentProductDescription({
              code: delivery.product_code,
              description: delivery.product_description,
              ...(delivery.is_current_product_reference ? { currentReference: true } : {}),
            });

            return (
              <li
                key={delivery.id}
                className="bg-card flex flex-col gap-2 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="product-code shrink-0 uppercase">{delivery.product_code}</span>
                    <OverflowTooltip className="text-muted-foreground">{description}</OverflowTooltip>
                  </div>
                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="data-value text-foreground font-semibold">
                      {formatCurrencyUSD(delivery.price_usd)} c/u
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-value">
                      {remainingQty} de {delivery.delivered_quantity} disp.
                    </span>
                  </div>
                </div>

                {delivery.available_quantity === 0 ? (
                  <Badge variant="secondary" className="w-fit shrink-0 text-[11px]">
                    Ya devuelto
                  </Badge>
                ) : remainingQty === 0 ? (
                  <Badge variant="secondary" className="w-fit shrink-0 text-[11px]">
                    Agregado
                  </Badge>
                ) : (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={rawQty}
                      onChange={(event) => handleQuantityChange(delivery.id, event.target.value)}
                      aria-label={`Cantidad a devolver de ${delivery.product_code} (${formatCurrencyUSD(delivery.price_usd)})`}
                      disabled={!exchangeRate.isReady}
                      className="h-7 w-14 px-2 text-right text-xs tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="h-7 gap-1 px-2 text-xs"
                      disabled={!exchangeRate.isReady || !isValidQty}
                      onClick={() => handleAddDelivery(delivery, remainingQty)}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      Agregar
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
