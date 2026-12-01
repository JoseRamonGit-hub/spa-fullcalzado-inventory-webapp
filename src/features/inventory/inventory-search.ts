import { normalizeSearchValue } from "@/utils/search";

export function createInventorySearch<T extends { code: string; description: string }>(products: T[]) {
  let index: { product: T; code: string; description: string }[] | undefined;

  return (input: string) => {
    const query = normalizeSearchValue(input);
    if (!query) return products;

    index ??= products.map((product) => ({
      product,
      code: normalizeSearchValue(product.code),
      description: normalizeSearchValue(product.description),
    }));

    const matches: T[] = [];
    for (const entry of index) {
      if (entry.code.includes(query) || entry.description.includes(query)) matches.push(entry.product);
    }
    return matches;
  };
}
