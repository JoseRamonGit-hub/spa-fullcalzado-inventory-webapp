import { normalizeSearchValue } from "@/utils/search";

type SearchableInventoryProduct = {
  code: string;
  description: string;
};

type NormalizedProductEntry = {
  code: string;
  description: string;
};

const normalizedIndexCache = new WeakMap<readonly SearchableInventoryProduct[], readonly NormalizedProductEntry[]>();

function getNormalizedIndex(products: readonly SearchableInventoryProduct[]): readonly NormalizedProductEntry[] {
  const cached = normalizedIndexCache.get(products);
  if (cached) return cached;

  const index = products.map((product) => ({
    code: normalizeSearchValue(product.code),
    description: normalizeSearchValue(product.description),
  }));
  normalizedIndexCache.set(products, index);
  return index;
}

export function searchInventoryProducts<T extends SearchableInventoryProduct>(products: T[], input: string): T[] {
  const query = normalizeSearchValue(input);
  if (!query) return products;

  const index = getNormalizedIndex(products);
  const matches: T[] = [];
  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    if (entry.code === query) {
      matches.unshift(products[i]);
    } else if (entry.code.includes(query) || entry.description.includes(query)) {
      matches.push(products[i]);
    }
  }
  return matches;
}
