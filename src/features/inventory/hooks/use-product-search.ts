import { useDeferredValue, useState } from "react";
import type { Product } from "@/types";
import { searchInventoryProducts } from "../inventory-search";

const EMPTY_PRODUCTS: never[] = [];

export function useProductSearch<TProduct extends Product>(products: TProduct[] | undefined) {
  const [searchInput, setSearchInput] = useState("");
  const deferredSearch = useDeferredValue(searchInput);
  const filteredProducts: TProduct[] = searchInventoryProducts(products ?? EMPTY_PRODUCTS, deferredSearch);

  return {
    searchInput,
    setSearchInput,
    filteredProducts,
  };
}
