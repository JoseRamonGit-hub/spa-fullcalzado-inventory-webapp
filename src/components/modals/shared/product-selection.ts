import { useProducts } from "@/features/inventory";
import { toSearchResult } from "@/components/product-search/utils";

export const MINIMUM_PRODUCT_QUANTITY = 1;
const PRODUCT_SELECTION_REQUIRED_ERROR = "Selecciona un producto";

const REQUIRED_FIELD_ERROR = "Requerido";
const MINIMUM_QUANTITY_ERROR = "Mín. 1";

export function validateProductSelection(productId: string) {
  return productId ? undefined : PRODUCT_SELECTION_REQUIRED_ERROR;
}

export function validateProductQuantity(value: number | null, availableStock?: number) {
  if (value === null || !Number.isFinite(value)) return REQUIRED_FIELD_ERROR;
  if (!Number.isInteger(value) || value < MINIMUM_PRODUCT_QUANTITY) return MINIMUM_QUANTITY_ERROR;
  if (availableStock != null && value > availableStock) {
    return `Stock insuficiente (disponible: ${availableStock})`;
  }

  return undefined;
}

export function useProductLookup() {
  const { data: products } = useProducts();

  const productsById = new Map((products ?? []).map((product) => [product.id, toSearchResult(product)]));

  function getProductById(productId: string) {
    if (!productId) return null;
    return productsById.get(productId) ?? null;
  }

  return { products, getProductById };
}

export function focusFirstNumberInput(formElement: HTMLFormElement | null) {
  requestAnimationFrame(() => {
    const quantityInput = formElement?.querySelector<HTMLInputElement>('input[data-numeric-input="true"]');
    quantityInput?.focus();
    quantityInput?.select();
  });
}
