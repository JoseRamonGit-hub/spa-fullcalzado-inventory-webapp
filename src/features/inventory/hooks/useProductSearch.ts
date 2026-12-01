import { useDeferredValue, useMemo, useState } from "react";
import type { Product } from "@/types";
import { createInventorySearch } from "../inventory-search";

export function useProductSearch<TProduct extends Product>(products: TProduct[] | undefined) {
  const [searchInput, setSearchInput] = useState("");
  const deferredSearch = useDeferredValue(searchInput);

  const searchProducts = useMemo(() => createInventorySearch(products ?? []), [products]);
  const filteredProducts = useMemo(() => searchProducts(deferredSearch), [searchProducts, deferredSearch]);

  return {
    searchInput,
    setSearchInput,
    filteredProducts,
  };
}
