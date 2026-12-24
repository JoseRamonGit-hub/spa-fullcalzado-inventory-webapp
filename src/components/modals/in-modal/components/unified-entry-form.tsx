import { useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Lock, LockOpen } from "lucide-react";
import { useAppForm } from "@/hooks/form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { ProductSearchResult } from "@/components/product-search/types";
import type { EntryCatalogEdit } from "@/types";
import { useEntryProducts } from "@/features/inventory";
import type { BatchItem, NewBatchItem, ExistingBatchItem } from "../batch-item";

const REQUIRED = "Requerido";
const INVALID = "Inválido";
const MIN_1 = "Mín. 1";
const MIN_PRICE = 0;
const MIN_QUANTITY = 1;

type UnifiedEntryFormProps = {
  canEditCatalog: boolean;
  pendingBatchItems: BatchItem[];
  onAddPendingBatchItem: (item: BatchItem) => void;
};

type UnifiedEntryDraft = {
  selectedProductId: string;
  description: string;
  priceUsd: number | null;
  quantityOrInitialStock: number | null;
};

const EMPTY_ENTRY_DRAFT: UnifiedEntryDraft = {
  selectedProductId: "",
  description: "",
  priceUsd: null,
  quantityOrInitialStock: null,
};

export function UnifiedEntryForm({ canEditCatalog, pendingBatchItems, onAddPendingBatchItem }: UnifiedEntryFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { data: products } = useEntryProducts();
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null);
  const [searchText, setSearchText] = useState("");
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [formResetKey, setFormResetKey] = useState(0);

  const isExistingMode = selectedProduct !== null;

  const form = useAppForm({
    defaultValues: EMPTY_ENTRY_DRAFT,
    onSubmit: async ({ value }) => {
      if (value.quantityOrInitialStock === null) return;

      if (isExistingMode) {
        const isDuplicate = pendingBatchItems.some(
          (item) => item.kind === "existing" && item.productId === value.selectedProductId,
        );
        if (isDuplicate) {
          toast.error(
            "Este producto ya está en el lote. Elimina la fila existente y vuelve a agregarlo con la cantidad correcta.",
          );
          return;
        }

        const product = products?.find(({ id }) => id === value.selectedProductId);
        if (!product) return;

        const changes: EntryCatalogEdit = {};
        if (canEditCatalog && isUnlocked) {
          const description = value.description.trim();
          if (description !== selectedProduct.description.trim() && description !== product.description.trim()) {
            changes.description = description;
          }
          if (
            value.priceUsd !== null &&
            value.priceUsd !== selectedProduct.price_usd &&
            value.priceUsd !== product.price_usd
          ) {
            changes.price_usd = value.priceUsd;
          }
        }

        const item: ExistingBatchItem = {
          tempId: crypto.randomUUID(),
          kind: "existing",
          productId: product.id,
          code: product.code,
          description: product.description,
          addedQuantity: value.quantityOrInitialStock,
          currentStock: product.stock,
          currentPriceUsd: product.price_usd,
          catalogEdit: Object.keys(changes).length ? changes : undefined,
        };
        onAddPendingBatchItem(item);
      } else {
        const code = searchText.trim();
        if (!code) {
          toast.error("Ingresa un código de producto.");
          return;
        }
        if (value.priceUsd === null) return;

        const item: NewBatchItem = {
          tempId: crypto.randomUUID(),
          kind: "new",
          code,
          description: value.description.trim(),
          priceUsd: value.priceUsd,
          initialStock: value.quantityOrInitialStock,
        };
        onAddPendingBatchItem(item);
      }

      form.reset();
      setSelectedProduct(null);
      setSearchText("");
      setIsUnlocked(false);
      setFormResetKey((k) => k + 1);

      requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLInputElement>("[cmdk-input]")?.focus();
      });
    },
  });

  const focusField = (name: string) => {
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
    });
  };

  const handleEnterWithNoResults = () => {
    focusField("description");
  };

  const handleSearchTextChange = (text: string) => {
    setSearchText(text);
  };

  const handleAfterProductSelect = (product: ProductSearchResult) => {
    setSelectedProduct(product);
    setSearchText("");
    form.setFieldValue("description", product.description);
    form.setFieldValue("priceUsd", product.price_usd);
    setIsUnlocked(false);

    focusField("quantityOrInitialStock");
  };

  const handleProductClear = () => {
    setSelectedProduct(null);
    setSearchText("");
    form.setFieldValue("description", "");
    form.setFieldValue("priceUsd", null);
    setIsUnlocked(false);
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    form.handleSubmit();
  };

  const isFieldLocked = isExistingMode && (!canEditCatalog || !isUnlocked);

  return (
    <form ref={formRef} onSubmit={handleFormSubmit}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div key={formResetKey} className="col-span-2 min-w-0 md:col-span-1">
          <form.AppField name="selectedProductId">
            {(field) => (
              <field.ProductSearchField
                products={products}
                label="Código"
                compact
                showPrice
                autoFocus
                searchText={searchText}
                onSearchTextChange={handleSearchTextChange}
                onEnterWithNoResults={handleEnterWithNoResults}
                onAfterSelect={handleAfterProductSelect}
                onClear={handleProductClear}
              />
            )}
          </form.AppField>
        </div>
        <div className="mt-3 hidden h-8 items-end md:flex">
          {!isExistingMode && searchText.trim() ? (
            <Badge variant="outline" className="text-[10px] whitespace-nowrap">
              Nuevo producto
            </Badge>
          ) : null}
        </div>
      </div>

      <fieldset className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_10rem_9rem_auto] md:items-end">
        <div className="col-span-2 sm:col-span-1">
          <form.AppField
            name="description"
            validators={{
              onChange: ({ value }) => {
                if (isFieldLocked) return undefined;
                return !value.trim() ? REQUIRED : undefined;
              },
            }}
          >
            {(field) => (
              <field.TextField
                label="Descripción"
                compact
                placeholder="Zapato deportivo negro T42"
                required={!isFieldLocked}
                disabled={isFieldLocked}
                className="h-8 text-sm"
                autoComplete="off"
              />
            )}
          </form.AppField>
        </div>

        <div className="col-span-1">
          <form.AppField
            name="priceUsd"
            validators={{
              onChange: ({ value }) => {
                if (isFieldLocked) return undefined;
                if (value === null) return REQUIRED;
                if (value < MIN_PRICE) return INVALID;
                return undefined;
              },
            }}
          >
            {(field) => (
              <field.NumberField
                label="Precio en USD"
                compact
                decimalScale={2}
                placeholder="0.00"
                required={!isFieldLocked}
                disabled={isFieldLocked}
                className="h-8 text-sm"
              />
            )}
          </form.AppField>
        </div>

        <div className="col-span-1">
          <form.AppField
            name="quantityOrInitialStock"
            validators={{
              onChange: ({ value }) => {
                if (value === null) return REQUIRED;
                if (value < MIN_QUANTITY) return MIN_1;
                return undefined;
              },
            }}
          >
            {(field) => (
              <field.NumberField
                label="Cantidad a ingresar"
                compact
                hideErrorMessage
                decimalScale={0}
                placeholder="0"
                required
                className="h-8 text-sm"
              />
            )}
          </form.AppField>
        </div>

        <div className="col-span-2 flex items-end gap-2 md:col-span-1">
          {isExistingMode && canEditCatalog && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={isUnlocked ? "secondary" : "outline"}
                  size="icon"
                  className="size-8 shrink-0 max-sm:h-9 max-sm:w-auto max-sm:flex-1 max-sm:gap-1.5 max-sm:px-3"
                  onClick={() => {
                    if (isUnlocked) {
                      const current = products?.find(({ id }) => id === selectedProduct.id) ?? selectedProduct;
                      setSelectedProduct(current);
                      form.setFieldValue("description", current.description);
                      form.setFieldValue("priceUsd", current.price_usd);
                    }
                    setIsUnlocked(!isUnlocked);
                  }}
                  aria-label={isUnlocked ? "Bloquear datos del producto" : "Editar datos del producto"}
                >
                  {isUnlocked ? (
                    <LockOpen className="size-3.5" aria-hidden="true" />
                  ) : (
                    <>
                      <Pencil className="size-3.5 sm:hidden" aria-hidden="true" />
                      <Lock className="hidden size-3.5 sm:block" aria-hidden="true" />
                    </>
                  )}
                  <span className="text-xs sm:hidden">{isUnlocked ? "Bloquear" : "Editar"}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4} className="hidden md:block">
                {isUnlocked ? "Bloquear" : "Editar datos"}
              </TooltipContent>
            </Tooltip>
          )}

          {isExistingMode && !canEditCatalog && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="max-sm:flex-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-8 shrink-0 max-sm:h-9 max-sm:w-full max-sm:gap-1.5 max-sm:px-3"
                    disabled
                    aria-label="Solo administradores pueden editar datos del producto"
                  >
                    <Lock className="size-3.5" aria-hidden="true" />
                    <span className="text-xs sm:hidden">Bloqueado</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4} className="hidden md:block">
                Solo admin puede editar descripción o precio
              </TooltipContent>
            </Tooltip>
          )}

          <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
            {([canSubmit, isSubmitting]) => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="submit"
                    variant="outline"
                    className="size-8 shrink-0 max-sm:h-9 max-sm:w-auto max-sm:flex-1 max-sm:gap-1.5 max-sm:px-3"
                    size="icon"
                    disabled={!canSubmit || isSubmitting}
                    aria-label="Agregar item al lote"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span className="text-xs sm:hidden">Agregar</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" sideOffset={4} className="hidden md:block">
                  Agregar <Kbd>Enter</Kbd>
                </TooltipContent>
              </Tooltip>
            )}
          </form.Subscribe>
        </div>
      </fieldset>
      {isExistingMode && !isFieldLocked && (
        <p className="text-muted-foreground mt-2 text-xs">
          Al confirmar la entrada, los cambios de precio o descripción se guardarán en el catálogo.
        </p>
      )}
    </form>
  );
}
