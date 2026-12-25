import { useRef } from "react";
import { useAppForm } from "@/hooks/form";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { Kbd } from "@/components/ui/kbd";
import { Plus } from "lucide-react";
import { convertUsdToVes } from "@/utils/money";
import {
  focusFirstNumberInput,
  useProductLookup,
  validateProductQuantity,
  validateProductSelection,
} from "@/components/modals/shared/product-selection";
import type { ModalExchangeRate } from "@/components/modals/shared/use-modal-exchange-rate";

type ProductReturnFormProps = {
  exchangeRate: ModalExchangeRate;
  requireStock?: boolean;
  onAddItem: (item: {
    productId: string;
    code: string;
    description: string;
    quantity: number;
    priceUsd: number;
    priceVes: number;
    availableStock: number;
  }) => void;
};

type ProductReturnDraft = {
  productId: string;
  quantity: number | null;
};

const EMPTY_RETURN_DRAFT: ProductReturnDraft = {
  productId: "",
  quantity: null,
};

export function ProductReturnForm({ exchangeRate, requireStock = false, onAddItem }: ProductReturnFormProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const { products, getProductById } = useProductLookup();

  const form = useAppForm({
    defaultValues: EMPTY_RETURN_DRAFT,
    onSubmit: async ({ value }) => {
      if (!exchangeRate.isReady || value.quantity === null) return;

      const product = getProductById(value.productId);
      if (!product) return;

      const priceVes = convertUsdToVes(product.price_usd, exchangeRate.value);

      onAddItem({
        productId: product.id,
        code: product.code,
        description: product.description,
        quantity: value.quantity,
        priceUsd: product.price_usd,
        priceVes,
        availableStock: product.stock,
      });

      form.reset();
    },
  });

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    form.handleSubmit();
  };

  const handleAfterProductSelection = () => {
    form.setFieldValue("quantity", null);
    focusFirstNumberInput(formRef.current);
  };

  const handleProductClear = () => {
    form.setFieldValue("quantity", null);
  };

  return (
    <form ref={formRef} onSubmit={handleFormSubmit} className="flex flex-col gap-2">
      <fieldset disabled={!exchangeRate.isReady} className="flex min-w-0 flex-col gap-3 md:flex-row md:items-end">
        <div className="min-w-0 flex-1">
          <form.AppField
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
                requireStock={requireStock}
                showPrice
                autoFocus
                allowInactive
                onAfterSelect={handleAfterProductSelection}
                onClear={handleProductClear}
              />
            )}
          </form.AppField>
        </div>

        <div className="flex shrink-0 items-end gap-2">
          <div className="w-28 shrink-0 md:w-32">
            <form.Subscribe selector={(state) => state.values.productId}>
              {(productId) => {
                const selectedProduct = getProductById(productId);

                return (
                  <form.AppField
                    name="quantity"
                    validators={{
                      onChange: ({ value }) => {
                        return validateProductQuantity(value, requireStock ? selectedProduct?.stock : undefined);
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
                  </form.AppField>
                );
              }}
            </form.Subscribe>
          </div>

          <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting]}>
            {([canSubmit, isSubmitting]) => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="submit"
                    variant="outline"
                    size="icon"
                    className="size-8 shrink-0 max-sm:h-9 max-sm:w-auto max-sm:flex-1 max-sm:gap-1.5 max-sm:px-3"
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
          </form.Subscribe>
        </div>
      </fieldset>
    </form>
  );
}
