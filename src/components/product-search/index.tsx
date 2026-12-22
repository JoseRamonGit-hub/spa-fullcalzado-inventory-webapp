import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Package, X } from "lucide-react";
import { useProducts } from "@/features/inventory";
import { cn } from "@/lib/utils";
import { formatCurrencyUSD } from "@/utils/formatters";
import { Button } from "@/components/ui/button";
import { OverflowTooltip } from "@/components/ui/overflow-tooltip";
import { toast } from "sonner";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { ProductSearchOptions, ProductSearchResult } from "./types";
import { toSearchResult } from "./utils";

type ProductSearchProps = {
  value: string;
  onChange: (product: ProductSearchResult | null) => void;
  searchText?: string;
  onSearchTextChange?: (text: string) => void;
  onEnterWithNoResults?: () => void;
  options?: ProductSearchOptions;
  isInvalid?: boolean;
  className?: string;
};

const RESULT_LIMIT = 3;
const SHELL_CLASS_NAME = "h-8 w-full min-w-0";
const CONTROL_CLASS_NAME =
  "bg-card h-8 w-full rounded-md border shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]";
const INVALID_CLASS_NAME = "border-destructive ring-destructive/20 dark:ring-destructive/40";
const VALID_CLASS_NAME = "border-input";

type SearchableProduct = ProductSearchResult & { active: boolean };

type ProductSearchIndex = {
  byId: ReadonlyMap<string, SearchableProduct>;
  entries: readonly { product: SearchableProduct; codeLower: string; descLower: string }[];
};

const productSearchIndexCache = new WeakMap<readonly SearchableProduct[], ProductSearchIndex>();

function getProductSearchIndex(products: readonly SearchableProduct[]): ProductSearchIndex {
  const cached = productSearchIndexCache.get(products);
  if (cached) return cached;

  const byId = new Map<string, SearchableProduct>();
  const entries = products.map((product) => {
    byId.set(product.id, product);
    return {
      product,
      codeLower: product.code.toLowerCase(),
      descLower: product.description.toLowerCase(),
    };
  });

  const index: ProductSearchIndex = { byId, entries };
  productSearchIndexCache.set(products, index);
  return index;
}

function findTopMatchingProducts(
  index: ProductSearchIndex,
  query: string,
  requireStock: boolean,
  limit: number,
): SearchableProduct[] {
  const exact: SearchableProduct[] = [];
  const prefix: SearchableProduct[] = [];
  const contains: SearchableProduct[] = [];
  const descOnly: SearchableProduct[] = [];

  for (const entry of index.entries) {
    if (requireStock && entry.product.stock <= 0) continue;

    if (entry.codeLower === query) {
      exact.push(entry.product);
      if (exact.length === limit) return exact;
    } else if (entry.codeLower.startsWith(query)) {
      if (exact.length + prefix.length < limit) prefix.push(entry.product);
    } else if (entry.codeLower.includes(query)) {
      if (exact.length + prefix.length + contains.length < limit) contains.push(entry.product);
    } else if (entry.descLower.includes(query)) {
      if (exact.length + prefix.length + contains.length + descOnly.length < limit) descOnly.push(entry.product);
    }
  }

  return [...exact, ...prefix, ...contains, ...descOnly].slice(0, limit);
}

function SelectedProductChip({
  product,
  showPrice,
  isInvalid,
  onClear,
  onKeyDown,
}: {
  product: SearchableProduct;
  showPrice: boolean;
  isInvalid: boolean;
  onClear: () => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}) {
  return (
    <div
      className={cn(
        "bg-primary/5 focus-within:border-ring focus-within:ring-ring/50 flex h-8 items-center gap-2 overflow-hidden rounded-md border px-2 transition-[color,box-shadow] focus-within:ring-[3px]",
        isInvalid ? INVALID_CLASS_NAME : "border-primary/25",
      )}
      onKeyDown={onKeyDown}
    >
      <span className="product-code bg-primary/10 border-primary/20 inline-flex h-6 shrink-0 items-center rounded-sm border px-2 text-xs uppercase">
        {product.code}
      </span>
      <OverflowTooltip className="flex-1 text-sm font-semibold">{product.description}</OverflowTooltip>
      {showPrice && (
        <span className="text-muted-foreground hidden shrink-0 text-xs tabular-nums md:inline">
          {formatCurrencyUSD(product.price_usd)}
        </span>
      )}
      <span
        className="text-muted-foreground bg-background/70 border-border/70 inline-flex h-6 shrink-0 items-center gap-1 rounded-sm border px-1.5 text-xs tabular-nums sm:hidden"
        aria-label={`${product.stock} en inventario`}
        title={`${product.stock} en inventario`}
      >
        <Package className="size-3" aria-hidden="true" />
        {product.stock}
      </span>
      <span className="text-muted-foreground bg-background/70 border-border/70 hidden h-6 shrink-0 items-center rounded-sm border px-2 text-xs tabular-nums sm:inline-flex">
        {product.stock} en inventario
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        onClick={onClear}
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive shrink-0"
        aria-label="Cambiar producto (Esc / Backspace)"
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

function getVerticalClipBounds(element: HTMLElement): { top: number; bottom: number } {
  let top = 0;
  let bottom = window.innerHeight;
  let current = element.parentElement;

  while (current) {
    const { overflowY } = window.getComputedStyle(current);
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "hidden" || overflowY === "clip") {
      const rect = current.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
    current = current.parentElement;
  }

  return { top, bottom };
}

const DROPDOWN_PREFERRED_HEIGHT = 184;
const DROPDOWN_MIN_HEIGHT = 96;

function SearchDropdown({
  products,
  showPrice,
  allowInactive,
  placement,
  maxHeight,
  onMouseDown,
  onSelect,
}: {
  products: SearchableProduct[];
  showPrice: boolean;
  allowInactive: boolean;
  placement: "bottom" | "top";
  maxHeight: number | null;
  onMouseDown: () => void;
  onSelect: (productId: string) => void;
}) {
  return (
    <div
      className={cn(
        "bg-popover absolute left-0 z-50 w-full rounded-md border shadow-lg",
        placement === "top" ? "bottom-full mb-1" : "top-full mt-1",
      )}
    >
      <CommandList
        className="max-h-44 overflow-y-auto"
        style={maxHeight !== null ? { maxHeight: `${maxHeight}px` } : undefined}
      >
        <CommandGroup>
          {products.map((product) => (
            <CommandItem
              key={product.id}
              value={product.id}
              onMouseDown={onMouseDown}
              onSelect={onSelect}
              className={cn("flex items-center gap-2 px-2.5 py-2", !product.active && !allowInactive && "opacity-50")}
            >
              <span className="product-code bg-primary/10 border-primary/20 inline-flex h-6 shrink-0 items-center rounded-sm border px-2 text-xs uppercase">
                {product.code}
              </span>
              <OverflowTooltip focusable={false} className="flex-1 text-sm">
                {product.description}
              </OverflowTooltip>
              {!product.active && (
                <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase">
                  Inactivo
                </span>
              )}
              {showPrice && (
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {formatCurrencyUSD(product.price_usd)}
                </span>
              )}
              <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">[{product.stock}]</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </div>
  );
}

export function ProductSearch(props: ProductSearchProps) {
  const { data: products } = useProducts();
  return <ProductSearchInput {...props} products={products} />;
}

export function ProductSearchInput({
  products,
  value,
  onChange,
  searchText: controlledSearchText,
  onSearchTextChange,
  onEnterWithNoResults,
  options,
  isInvalid = false,
  className,
}: ProductSearchProps & { products: readonly SearchableProduct[] | undefined }) {
  const { requireStock = false, showPrice = false, autoFocus = false, allowInactive = false } = options ?? {};
  const [internalSearch, setInternalSearch] = useState("");
  const isSearchControlled = controlledSearchText !== undefined;
  const search = isSearchControlled ? controlledSearchText : internalSearch;
  const [open, setOpen] = useState(false);
  const [dropdownLayout, setDropdownLayout] = useState<{
    placement: "bottom" | "top";
    maxHeight: number | null;
  }>({ placement: "bottom", maxHeight: null });
  const skipBlurRef = useRef(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const commandRootRef = useRef<HTMLDivElement>(null);

  const productIndex = products ? getProductSearchIndex(products) : null;
  const selectedProduct = productIndex && value ? (productIndex.byId.get(value) ?? null) : null;

  const query = search.trim().toLowerCase();
  const filteredProducts =
    !productIndex || !query ? [] : findTopMatchingProducts(productIndex, query, requireStock, RESULT_LIMIT);

  function focusInput() {
    requestAnimationFrame(() => {
      commandRootRef.current?.querySelector<HTMLInputElement>("[cmdk-input]")?.focus();
    });
  }

  function updateSearch(text: string) {
    if (!isSearchControlled) setInternalSearch(text);
    onSearchTextChange?.(text);
  }

  function handleSelect(productId: string) {
    const product = productIndex?.byId.get(productId);
    if (!product) return;

    if (!product.active && !allowInactive) {
      toast.warning("Este producto está inactivo y no puede recibir cargas de inventario.");
      return;
    }

    onChange(toSearchResult(product));
    skipBlurRef.current = false;
    updateSearch("");
    setOpen(false);
  }

  function handleClear() {
    onChange(null);
    updateSearch("");
    setOpen(false);
  }

  function handleInputBlur() {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    setOpen(false);
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }

    if (event.key === "Enter" && filteredProducts.length === 0 && search.trim()) {
      event.preventDefault();
      setOpen(false);
      onEnterWithNoResults?.();
      return;
    }

    if (event.key === "Tab" && open) {
      setOpen(false);
    }
  }

  function handleChipKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" && event.key !== "Backspace" && event.key !== "Delete") return;
    event.preventDefault();
    handleClear();
  }

  useEffect(() => {
    if (!autoFocus || selectedProduct) return;
    focusInput();
  }, [autoFocus, selectedProduct]);

  const showDropdown = open && search.length > 0 && filteredProducts.length > 0;

  useLayoutEffect(() => {
    if (!showDropdown) return;

    const updatePlacement = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) return;

      const bounds = getVerticalClipBounds(anchor);
      const spaceBelow = Math.max(0, bounds.bottom - rect.bottom - 8);
      const spaceAbove = Math.max(0, rect.top - bounds.top - 8);
      const placement = spaceBelow < DROPDOWN_PREFERRED_HEIGHT && spaceAbove > spaceBelow ? "top" : "bottom";
      const available = placement === "top" ? spaceAbove : spaceBelow;
      const maxHeight =
        available > 0 && available < DROPDOWN_PREFERRED_HEIGHT
          ? Math.max(DROPDOWN_MIN_HEIGHT, Math.floor(available))
          : null;

      setDropdownLayout((prev) =>
        prev.placement === placement && prev.maxHeight === maxHeight ? prev : { placement, maxHeight },
      );
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [showDropdown, filteredProducts.length]);

  useEffect(() => {
    if (!showDropdown) return;

    const handleNativeKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!anchorRef.current?.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    };

    window.addEventListener("keydown", handleNativeKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleNativeKeyDown, { capture: true });
  }, [showDropdown]);

  if (selectedProduct) {
    return (
      <div className={cn(SHELL_CLASS_NAME, className)}>
        <SelectedProductChip
          product={selectedProduct}
          showPrice={showPrice}
          isInvalid={isInvalid}
          onClear={handleClear}
          onKeyDown={handleChipKeyDown}
        />
      </div>
    );
  }

  return (
    <div className={cn(SHELL_CLASS_NAME, className)}>
      <div ref={anchorRef} className="relative">
        <Command
          ref={commandRootRef}
          shouldFilter={false}
          className={cn(
            CONTROL_CLASS_NAME,
            "**:data-[slot=command-input-wrapper]:h-full **:data-[slot=command-input-wrapper]:border-b-0",
            "**:data-[slot=command-input]:h-full **:data-[slot=command-input]:py-0",
            isInvalid ? INVALID_CLASS_NAME : VALID_CLASS_NAME,
          )}
        >
          <CommandInput
            placeholder="Buscar por código o descripción…"
            value={search}
            onValueChange={(v) => {
              updateSearch(v);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={handleInputBlur}
            onKeyDown={handleInputKeyDown}
            className="text-sm"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />

          {showDropdown && (
            <SearchDropdown
              products={filteredProducts}
              showPrice={showPrice}
              allowInactive={allowInactive}
              placement={dropdownLayout.placement}
              maxHeight={dropdownLayout.maxHeight}
              onMouseDown={() => {
                skipBlurRef.current = true;
              }}
              onSelect={handleSelect}
            />
          )}
        </Command>
      </div>
    </div>
  );
}
