import { useRef } from "react";
import { useAppForm } from "@/hooks/form";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Plus } from "lucide-react";
import { formatCurrencyUSD, formatCurrencyVES } from "@/utils/formatters";
import { convertUsdToVes, multiplyUsdByQuantity } from "@/utils/money";
import type { PendingSaleLine } from "../types";
import {
  focusFirstNumberInput,
  MINIMUM_PRODUCT_QUANTITY,
  useProductLookup,
  validateProductQuantity,
  validateProductSelection,
} from "@/components/modals/shared/product-selection";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";

type ProductSaleFormProps = {
  exchangeRate: ModalExchangeRate;
  onAddPendingSaleLine: (saleLine: PendingSaleLine) => void;
};

type ProductSaleDraft = {
  productId: string;
  quantity: number | null;
};

const EMPTY_SALE_DRAFT: ProductSaleDraft = {
  productId: "",
  quantity: null,
};

export function ProductSaleForm({ exchangeRate, onAddPendingSaleLine }: ProductSaleFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { products, getProductById } = useProductLookup();

  const saleForm = useAppForm({
    defaultValues: EMPTY_SALE_DRAFT,
    onSubmit: async ({ value }) => {
      if (!exchangeRate.isReady || value.quantity === null) return;

      const product = getProductById(value.productId);
      if (!product) return;

      const priceVes = convertUsdToVes(product.price_usd, exchangeRate.value);
      const totalUsd = multiplyUsdByQuantity(product.price_usd, value.quantity);

      onAddPendingSaleLine({
        tempId: crypto.randomUUID(),
        productId: product.id,
        code: product.code,
        description: product.description,
        quantity: value.quantity,
        priceUsd: product.price_usd,
        priceVes,
        totalUsd,
        totalVes: convertUsdToVes(totalUsd, exchangeRate.value),
        availableStock: product.stock,
      });

      saleForm.reset();
    },
  });

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    saleForm.handleSubmit();
  };

  const handleAfterProductSelection = () => {
    saleForm.setFieldValue("quantity", null);
    focusFirstNumberInput(formRef.current);
  };

  const handleProductClear = () => {
    saleForm.setFieldValue("quantity", null);
  };

  return (
    <form ref={formRef} onSubmit={handleFormSubmit}>
      <fieldset
        disabled={!exchangeRate.isReady}
        className="grid min-w-0 grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_8rem_2.5rem] md:items-end"
      >
        <div className="col-span-2 min-w-0 md:col-span-1">
          <saleForm.AppField
            name="productId"
            validators={{
              onChange: ({ value }) => validateProductSelection(value),
            }}
          >
            {(field) => (
              <field.ProductSearchField
                products={products}
                label="Producto"
                compact
                requireStock
                showPrice
                autoFocus
                allowInactive
                onAfterSelect={handleAfterProductSelection}
                onClear={handleProductClear}
              />
            )}
          </saleForm.AppField>
        </div>

        <div className="relative min-w-0">
          <saleForm.Subscribe selector={(state) => state.values.productId}>
            {(productId) => {
              const selectedProduct = getProductById(productId);

              return (
                <saleForm.AppField
                  name="quantity"
                  validators={{
                    onChange: ({ value }) => {
                      return validateProductQuantity(value, selectedProduct?.stock);
                    },
                  }}
                >
                  {(field) => (
                    <field.NumberField
                      label="Cantidad"
                      compact
                      hideErrorMessage
                      decimalScale={0}
                      placeholder={productId ? "0" : "Selecciona"}
                      disabled={!productId}
                      required
                      className="h-8 text-sm"
                    />
                  )}
                </saleForm.AppField>
              );
            }}
          </saleForm.Subscribe>

          <saleForm.Subscribe
            selector={(state) => ({ quantity: state.values.quantity, productId: state.values.productId })}
          >
            {({ quantity, productId }) => {
              const product = getProductById(productId);
              if (!product || !quantity || quantity < MINIMUM_PRODUCT_QUANTITY || quantity > product.stock) return null;

              const totalUsd = multiplyUsdByQuantity(product.price_usd, quantity);
              const totalVes = convertUsdToVes(totalUsd, exchangeRate.value);

              return (
                <div className="bg-popover text-popover-foreground animate-in fade-in slide-in-from-top-1 absolute top-full left-0 z-30 mt-1.5 w-44 rounded-md border px-2.5 py-2 text-[11px] shadow-md">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground text-[10px] font-semibold uppercase">Subtotal</span>
                    <span className="font-semibold tabular-nums">{formatCurrencyUSD(totalUsd)}</span>
                  </div>
                  <div className="border-border/60 mt-1.5 flex items-center justify-between gap-3 border-t pt-1.5">
                    <span className="text-muted-foreground text-[10px]">Bs</span>
                    <span className="font-medium tabular-nums">{formatCurrencyVES(totalVes)}</span>
                  </div>
                </div>
              );
            }}
          </saleForm.Subscribe>
        </div>

        <saleForm.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
          {([canSubmit, isSubmitting]) => (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="submit"
                  variant="outline"
                  size="icon"
                  className="h-8 w-full shrink-0 gap-1.5 self-end px-3 sm:size-8 sm:px-0"
                  disabled={!canSubmit || isSubmitting}
                  aria-label="Agregar producto"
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
        </saleForm.Subscribe>
      </fieldset>
    </form>
  );
}
