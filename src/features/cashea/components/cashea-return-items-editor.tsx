import { useId, useState } from "react";
import { Check, Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { COMPACT_FIELD_LABEL_CLASS_NAME } from "@/components/forms/field-wrapper";
import { ReturnMovementBadge } from "@/components/modals/return-modal/components/return-movement-badge";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { ProductSearch } from "@/components/product-search";
import type { ProductSearchResult } from "@/components/product-search/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TableHead } from "@/components/ui/table";
import { useAppForm } from "@/hooks/form";
import { formatCurrencyUSD } from "@/utils/formatters";
import {
  addProductToCasheaReturnItems,
  getCasheaReturnItemsTotalUsd,
  getCasheaReturnLineTotalUsd,
  removeCasheaReturnItem,
  resolveCasheaReturnItemPrice,
  updateCasheaReturnItemQuantity,
  type CasheaReturnDraftItem,
  type CasheaReturnOriginalLine,
} from "../cashea-return-draft";

type CasheaReturnItemsEditorProps = {
  items: readonly CasheaReturnDraftItem[];
  onChange: (items: CasheaReturnDraftItem[]) => void;
  originalLines?: readonly CasheaReturnOriginalLine[];
  preserveHistoricalPrices?: boolean;
  onRestore?: () => void;
  onKeepItem?: (item: CasheaReturnDraftItem) => void;
  replacementItems?: readonly CasheaReturnDraftItem[];
  isReplacement?: boolean;
};

export function CasheaReturnItemsEditor({
  items,
  onChange,
  originalLines,
  preserveHistoricalPrices,
  onRestore,
  onKeepItem,
  replacementItems = [],
  isReplacement = false,
}: CasheaReturnItemsEditorProps) {
  const headingId = useId();
  const isReturn = originalLines !== undefined;
  const quantityField = isReturn ? "returnQuantity" : "exchangeQuantity";
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const itemsTotalUsd = getCasheaReturnItemsTotalUsd(items);

  const form = useAppForm({
    defaultValues: { returnQuantity: 1, exchangeQuantity: 1 },
    onSubmit: ({ value, formApi }) => {
      if (!selectedProduct) return;
      const product = {
        id: selectedProduct.id,
        code: selectedProduct.code,
        description: selectedProduct.description,
        priceUsd: selectedProduct.price_usd,
      };
      const historicalPrices = (originalLines ?? [])
        .filter((line) => line.productId === product.id)
        .map((line) => line.priceUsd);
      if (preserveHistoricalPrices && new Set(historicalPrices).size > 1) {
        setAddError(
          "Este producto tiene varios precios históricos. Ajusta la cantidad en el renglón correspondiente o restaura los originales.",
        );
        return;
      }
      if (resolveCasheaReturnItemPrice(product, originalLines ?? []).unitPriceUsd <= 0) {
        setAddError("El producto seleccionado debe tener un precio positivo.");
        return;
      }
      onChange(addProductToCasheaReturnItems(items, product, value[quantityField], originalLines ?? []));
      setSelectedProduct(null);
      setAddError(null);
      formApi.reset();
    },
  });

  return (
    <section aria-labelledby={headingId} className="bg-card shrink-0 overflow-hidden rounded-md border">
      <div className="bg-muted/60 flex min-h-8 flex-wrap items-center justify-between gap-2 border-b px-3 py-1">
        <div className="flex min-w-0 items-center gap-2">
          <ReturnMovementBadge kind={isReturn ? "entry" : "exit"} />
          <h3 id={headingId} className="operational-label text-muted-foreground">
            {isReturn ? "Productos a devolver" : isReplacement ? "Productos de la nueva Venta" : "Productos de salida"}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <span className="data-value text-foreground text-xs font-semibold">{formatCurrencyUSD(itemsTotalUsd)}</span>
          )}
          {onRestore && (
            <Button type="button" variant="ghost" size="xs" onClick={onRestore}>
              <RotateCcw data-icon="inline-start" aria-hidden="true" />
              Restaurar originales
            </Button>
          )}
        </div>
      </div>

      {onKeepItem && (
        <p className="bg-muted/20 text-muted-foreground border-b px-3 py-1.5 text-xs">
          Incluye los Productos que el cliente conserva. Usa «Conservar» para agregarlos también a la nueva Venta.
        </p>
      )}

      {items.length > 0 ? (
        <div className="custom-scrollbar overflow-x-auto text-xs [&_td]:px-2 [&_td]:py-1.5 sm:[&_td]:px-3 [&_th]:py-1.5 max-sm:[&_th]:px-2">
          <ConfirmDialogLineTable
            header={
              <>
                <TableHead scope="col">Producto</TableHead>
                <TableHead scope="col" className="text-right">
                  Precio unit.
                </TableHead>
                <TableHead scope="col" className="text-center">
                  Cantidad
                </TableHead>
                <TableHead scope="col" className="text-right">
                  Subtotal
                </TableHead>
                <TableHead scope="col" className={onKeepItem ? "w-28 text-right" : "w-9 text-right"}>
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </>
            }
          >
            {items.map((item) => {
              const lineTotalUsd = getCasheaReturnLineTotalUsd(item);
              const replacementQuantity =
                replacementItems.find((line) => line.productId === item.productId)?.quantity ?? 0;
              const isFullyKept = replacementQuantity >= item.quantity;

              return (
                <ConfirmDialogLineRow key={`${item.productId}:${item.unitPriceUsd}`}>
                  <td className="min-w-0 align-middle">
                    <ModalProductIdentity code={item.code} description={item.description} />
                    <Badge
                      variant={item.priceSource === "historical" ? "secondary" : "outline"}
                      className="mt-1 px-1.5 py-0 text-[10px] leading-4 font-medium"
                    >
                      {item.priceSource === "historical" ? "Precio histórico" : "Precio catálogo"}
                    </Badge>
                  </td>
                  <td className="data-value text-right align-middle whitespace-nowrap">
                    {formatCurrencyUSD(item.unitPriceUsd)}
                  </td>
                  <td className="align-middle whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label={`Disminuir cantidad de ${item.code}`}
                        disabled={item.quantity <= 1}
                        onClick={() => onChange(updateCasheaReturnItemQuantity(items, item, item.quantity - 1))}
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <span
                        aria-label={`Cantidad de ${item.code}`}
                        className="tabular-value inline-block min-w-5 text-center font-semibold"
                      >
                        {item.quantity}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label={`Aumentar cantidad de ${item.code}`}
                        onClick={() => onChange(updateCasheaReturnItemQuantity(items, item, item.quantity + 1))}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                  <td className="data-value text-right align-middle font-semibold whitespace-nowrap">
                    {formatCurrencyUSD(lineTotalUsd)}
                  </td>
                  <td className="text-right align-middle whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      {onKeepItem && (
                        <Button
                          type="button"
                          variant={isFullyKept ? "secondary" : "outline"}
                          size="xs"
                          aria-label={`Conservar ${item.code}`}
                          disabled={isFullyKept}
                          onClick={() => onKeepItem(item)}
                        >
                          {isFullyKept && <Check data-icon="inline-start" aria-hidden="true" />}
                          Conservar
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={`Quitar ${item.code}`}
                        onClick={() => onChange(removeCasheaReturnItem(items, item))}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </ConfirmDialogLineRow>
              );
            })}
          </ConfirmDialogLineTable>
        </div>
      ) : (
        isReturn && (
          <p className="text-muted-foreground px-3 py-4 text-center text-xs">
            Agrega al menos un producto o restaura los de la venta original.
          </p>
        )
      )}

      <form
        className="bg-muted/25 flex flex-col gap-2 border-t px-3 py-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label className={COMPACT_FIELD_LABEL_CLASS_NAME}>
              {isReturn ? "Agregar producto" : isReplacement ? "Producto de la nueva Venta" : "Producto de salida"}
            </Label>
            <ProductSearch
              className="min-w-0 flex-1"
              value={selectedProduct?.id ?? ""}
              onChange={(product) => {
                setSelectedProduct(product);
                setAddError(null);
              }}
              options={{ showPrice: true, allowInactive: isReturn }}
            />
          </div>
          <div className="flex items-end gap-2">
            <div className="w-20">
              <form.AppField
                name={quantityField}
                validators={{
                  onChange: ({ value }) =>
                    !Number.isInteger(value) || value <= 0 ? "Ingresa un número entero mayor a 0." : undefined,
                }}
              >
                {(field) => (
                  <field.NumberField
                    label="Cantidad"
                    compact
                    min={1}
                    step={1}
                    required
                    className="bg-card h-8 text-sm tabular-nums"
                  />
                )}
              </form.AppField>
            </div>
            <form.Subscribe selector={(state) => state.canSubmit && !state.isSubmitting}>
              {(canSubmit) => (
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="bg-card h-8"
                  disabled={!selectedProduct || !canSubmit}
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  Agregar
                </Button>
              )}
            </form.Subscribe>
          </div>
        </div>
        <p className="text-muted-foreground text-[11px] leading-snug">
          {isReturn
            ? "Los Productos de la Venta conservan su precio histórico. Los demás usan el precio de catálogo."
            : isReplacement
              ? "Agrega otros Productos que se lleva el cliente en la nueva Venta."
              : "Agrega los Productos que se lleva el cliente para registrar un Cambio."}
        </p>
        {addError && (
          <p role="alert" className="text-destructive text-xs font-medium">
            {addError}
          </p>
        )}
      </form>
    </section>
  );
}
