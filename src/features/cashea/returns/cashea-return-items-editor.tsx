import { useId, useState } from "react";
import { Check, Minus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { ReturnMovementBadge } from "@/features/returns";
import { useProducts } from "@/features/inventory";
import {
  ConfirmDialogLineRow,
  ConfirmDialogLineTable,
  ModalProductIdentity,
} from "@/components/modals/shared/modal-ui";
import { ProductSearch } from "@/components/product-search";
import type { ProductSearchResult } from "@/components/product-search/types";
import { Button } from "@/components/ui/button";
import { TableHead } from "@/components/ui/table";
import { useAppForm } from "@/hooks/form";
import { cn } from "@/lib/utils";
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
} from "./cashea-return-draft";

type CasheaReturnItemsEditorProps = {
  items: readonly CasheaReturnDraftItem[];
  onChange: (items: CasheaReturnDraftItem[]) => void;
  originalLines?: readonly CasheaReturnOriginalLine[];
  preserveHistoricalPrices?: boolean;
  isEditing?: boolean;
  onEditingChange?: (isEditing: boolean) => void;
  onRestore?: () => void;
  onKeepItem?: (item: CasheaReturnDraftItem) => void;
  replacementItems?: readonly CasheaReturnDraftItem[];
};

export function CasheaReturnItemsEditor({
  items,
  onChange,
  originalLines,
  preserveHistoricalPrices,
  isEditing = true,
  onEditingChange,
  onRestore,
  onKeepItem,
  replacementItems = [],
}: CasheaReturnItemsEditorProps) {
  const headingId = useId();
  const { data: products } = useProducts({ enabled: isEditing });
  const isReturn = originalLines !== undefined;
  const quantityField = isReturn ? "returnQuantity" : "exchangeQuantity";
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const itemsTotalUsd = getCasheaReturnItemsTotalUsd(items);
  const showActionsColumn = isEditing || Boolean(onKeepItem);

  const defaultValues: { returnQuantity: number | null; exchangeQuantity: number | null } = {
    returnQuantity: 1,
    exchangeQuantity: 1,
  };

  const form = useAppForm({
    defaultValues,
    onSubmit: ({ value, formApi }) => {
      const quantity = value[quantityField];
      if (!selectedProduct || quantity === null) return;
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
      onChange(addProductToCasheaReturnItems(items, product, quantity, originalLines ?? []));
      setSelectedProduct(null);
      setAddError(null);
      formApi.reset();
    },
  });

  const tableMinWidth =
    isEditing && onKeepItem ? "min-w-[33rem]" : isEditing || onKeepItem ? "min-w-[28rem]" : "min-w-[22rem]";

  return (
    <section aria-labelledby={headingId} className="bg-card shrink-0 rounded-md border">
      <div className="bg-muted/50 flex min-h-8 flex-wrap items-center justify-between gap-2 rounded-t-[calc(var(--radius-md)-1px)] border-b px-3 py-1">
        <div className="flex min-w-0 items-center gap-2">
          <ReturnMovementBadge kind={isReturn ? "entry" : "exit"} />
          <h3 id={headingId} className="operational-label text-muted-foreground">
            {isReturn ? "Productos a devolver" : "Nueva compra"}
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          {items.length > 0 && (
            <span className="data-value text-foreground text-xs font-semibold">{formatCurrencyUSD(itemsTotalUsd)}</span>
          )}
          {onRestore && (
            <Button type="button" variant="ghost" size="xs" onClick={onRestore}>
              <RotateCcw data-icon="inline-start" aria-hidden="true" />
              Restaurar originales
            </Button>
          )}
          {onEditingChange && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground hover:text-foreground"
              aria-label={isEditing ? "Terminar edición de productos a devolver" : "Editar productos a devolver"}
              onClick={() => onEditingChange(!isEditing)}
            >
              {isEditing ? (
                "Listo"
              ) : (
                <>
                  <Pencil data-icon="inline-start" aria-hidden="true" />
                  Editar
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {onKeepItem && (
        <p className="text-muted-foreground border-b px-3 py-1.5 text-xs">
          Usa «Conservar» en los productos que el cliente mantiene.
        </p>
      )}

      {items.length > 0 ? (
        <div
          className={cn(
            "custom-scrollbar overflow-x-auto text-xs [&_td]:px-2 [&_td]:py-2 sm:[&_td]:px-3 [&_th]:py-1.5 [&_th]:whitespace-nowrap max-sm:[&_th]:px-2",
            !isEditing && "overflow-hidden rounded-b-[calc(var(--radius-md)-1px)]",
          )}
        >
          <ConfirmDialogLineTable
            className={tableMinWidth}
            header={
              <>
                <TableHead scope="col" className="min-w-40">
                  Producto
                </TableHead>
                <TableHead scope="col" className="w-px text-right">
                  Precio unit.
                </TableHead>
                <TableHead scope="col" className={cn("w-px", isEditing ? "text-center" : "text-right")}>
                  {isEditing ? "Cantidad" : "Cant."}
                </TableHead>
                <TableHead scope="col" className="w-px text-right">
                  Subtotal
                </TableHead>
                {showActionsColumn && (
                  <TableHead scope="col" className="w-px text-right">
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                )}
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
                    <span className="text-muted-foreground mt-0.5 block text-[11px] leading-tight font-normal">
                      {item.priceSource === "historical" ? "Precio histórico" : "Precio catálogo"}
                    </span>
                  </td>
                  <td className="data-value text-muted-foreground text-right align-middle font-normal whitespace-nowrap">
                    {formatCurrencyUSD(item.unitPriceUsd)}
                  </td>
                  <td className={cn("align-middle whitespace-nowrap", !isEditing && "text-right")}>
                    {isEditing ? (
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
                          className="tabular-value inline-block min-w-5 text-center font-medium"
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
                    ) : (
                      <span aria-label={`Cantidad de ${item.code}`} className="tabular-value font-medium">
                        {item.quantity}
                      </span>
                    )}
                  </td>
                  <td className="data-value text-foreground text-right align-middle font-medium whitespace-nowrap">
                    {formatCurrencyUSD(lineTotalUsd)}
                  </td>
                  {showActionsColumn && (
                    <td className="text-right align-middle whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {onKeepItem && (
                          <Button
                            type="button"
                            variant={isFullyKept ? "ghost" : "outline"}
                            size="xs"
                            className={isFullyKept ? "text-muted-foreground" : undefined}
                            aria-label={`Conservar ${item.code}`}
                            disabled={isFullyKept}
                            onClick={() => onKeepItem(item)}
                          >
                            {isFullyKept && <Check data-icon="inline-start" aria-hidden="true" />}
                            Conservar
                          </Button>
                        )}
                        {isEditing && (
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
                        )}
                      </div>
                    </td>
                  )}
                </ConfirmDialogLineRow>
              );
            })}
          </ConfirmDialogLineTable>
        </div>
      ) : (
        isReturn && (
          <p className="text-muted-foreground px-3 py-3 text-center text-xs">
            Agrega al menos un producto o restaura los de la venta original.
          </p>
        )
      )}

      {isEditing && (
        <form
          className="bg-muted/20 flex flex-col gap-1.5 rounded-b-[calc(var(--radius-md)-1px)] border-t px-3 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ProductSearch
              products={products}
              className="min-w-0 flex-1"
              value={selectedProduct?.id ?? ""}
              onChange={(product) => {
                setSelectedProduct(product);
                setAddError(null);
              }}
              options={{ showPrice: true, allowInactive: isReturn }}
            />
            <div className="flex items-center gap-1.5">
              <div className="w-16">
                <form.AppField
                  name={quantityField}
                  validators={{
                    onChange: ({ value }) =>
                      value === null || !Number.isInteger(value) || value <= 0
                        ? "Ingresa un número entero mayor a 0."
                        : undefined,
                  }}
                >
                  {(field) => (
                    <field.NumberField
                      label="Cantidad"
                      compact
                      hideLabel
                      hideErrorMessage
                      decimalScale={0}
                      required
                      className="bg-card h-8 text-sm"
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
                    className="bg-card h-8 shrink-0"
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
            <p role="alert" className="text-destructive text-xs font-medium">
              {addError}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
