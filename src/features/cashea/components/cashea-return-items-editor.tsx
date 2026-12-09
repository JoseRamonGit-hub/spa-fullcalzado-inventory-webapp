import { useId, useState } from "react";
import { Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ConfirmDialogTableSection,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { ProductSearch } from "@/components/product-search";
import type { ProductSearchResult } from "@/components/product-search/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import { useAppForm } from "@/hooks/form";
import { formatCurrencyUSD } from "@/utils/formatters";
import {
  addProductToCasheaReturnItems,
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
};

export function CasheaReturnItemsEditor({
  items,
  onChange,
  originalLines,
  preserveHistoricalPrices,
  onRestore,
}: CasheaReturnItemsEditorProps) {
  const headingId = useId();
  const isReturn = originalLines !== undefined;
  const quantityField = isReturn ? "returnQuantity" : "exchangeQuantity";
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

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
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold">
          {isReturn ? "Productos a devolver" : "Productos de salida"}
        </h3>
        {onRestore && (
          <Button type="button" variant="ghost" size="xs" onClick={onRestore}>
            <RotateCcw data-icon="inline-start" aria-hidden="true" />
            Restaurar originales
          </Button>
        )}
      </div>

      {items.length > 0 ? (
        <ConfirmDialogTableSection className="bg-card border-border/80">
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
                <TableHead scope="col" className="w-9">
                  <span className="sr-only">Quitar</span>
                </TableHead>
              </>
            }
          >
            {items.map((item) => {
              const lineTotalUsd = getCasheaReturnLineTotalUsd(item);
              return (
                <ConfirmDialogLineRow key={`${item.productId}:${item.unitPriceUsd}`}>
                  <td className="min-w-0 align-middle">
                    <ModalProductIdentity code={item.code} description={item.description} />
                    <Badge variant="outline" className="mt-1 text-[10px] font-normal">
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
                        className="tabular-value inline-block min-w-6 text-center font-semibold"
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
                  <td className="text-right align-middle">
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
                  </td>
                </ConfirmDialogLineRow>
              );
            })}
          </ConfirmDialogLineTable>
        </ConfirmDialogTableSection>
      ) : (
        isReturn && (
          <p className="text-muted-foreground rounded-md border border-dashed px-3 py-4 text-center text-xs">
            Agrega al menos un producto o restaura los de la venta original.
          </p>
        )
      )}

      <form
        className="bg-muted/25 flex flex-col gap-2 rounded-md border p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void form.handleSubmit();
        }}
      >
        <p className="text-muted-foreground text-xs font-medium">
          {isReturn
            ? "Los Productos de la Venta conservan su precio histórico. Los demás usan el precio de catálogo."
            : "Agrega los Productos que se lleva el cliente para registrar un Cambio."}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <ProductSearch
            className="min-w-0 flex-1"
            value={selectedProduct?.id ?? ""}
            onChange={(product) => {
              setSelectedProduct(product);
              setAddError(null);
            }}
            options={{ showPrice: true, allowInactive: isReturn }}
          />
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
                    className="h-8 text-sm tabular-nums"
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
                  className="h-8"
                  disabled={!selectedProduct || !canSubmit}
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  Agregar
                </Button>
              )}
            </form.Subscribe>
          </div>
        </div>
        {addError && (
          <p role="alert" className="text-destructive text-xs">
            {addError}
          </p>
        )}
      </form>
    </section>
  );
}
