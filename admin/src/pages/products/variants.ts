import type { Product, ProductOption, ProductVariantInput } from "~/api/types";

/** Editable variant row. Money fields are integer minor units (null = not entered yet). */
export interface VariantDraft {
  key: string;
  id?: string;
  sku: string;
  optionValues: string[];
  price: number | null;
  compareAtPrice: number | null;
  cost: number | null;
  lowStockThreshold: number;
  initialStock: number;
  available?: number;
}

export const variantKey = (values: string[]) => values.join(" / ");

/** Options that actually contribute to the matrix. */
export const usableOptions = (options: ProductOption[]) =>
  options.filter((o) => o.name.trim() && o.values.length > 0).map((o) => ({ name: o.name.trim(), values: o.values }));

/** Every combination of option values; one empty combination when there are no options. */
export function combinations(options: ProductOption[]): string[][] {
  return usableOptions(options).reduce<string[][]>(
    (acc, option) => acc.flatMap((combo) => option.values.map((v) => [...combo, v])),
    [[]],
  );
}

function blank(values: string[], template?: VariantDraft): VariantDraft {
  return {
    key: variantKey(values),
    sku: "",
    optionValues: values,
    price: template?.price ?? null,
    compareAtPrice: template?.compareAtPrice ?? null,
    cost: template?.cost ?? null,
    lowStockThreshold: template?.lowStockThreshold ?? 3,
    initialStock: 0,
  };
}

/** Rebuilds the variant matrix, keeping rows whose option values still exist. */
export function buildMatrix(options: ProductOption[], existing: VariantDraft[]): VariantDraft[] {
  const byKey = new Map(existing.map((v) => [v.key, v]));
  return combinations(options).map((values) => byKey.get(variantKey(values)) ?? blank(values, existing[0]));
}

export function fromProduct(product: Product): VariantDraft[] {
  return [...product.variants]
    .sort((a, b) => a.position - b.position)
    .map((v) => ({
      key: variantKey(v.optionValues),
      id: v.id,
      sku: v.sku,
      optionValues: v.optionValues,
      price: v.price,
      compareAtPrice: v.compareAtPrice,
      cost: v.cost,
      lowStockThreshold: v.lowStockThreshold,
      initialStock: 0,
      available: v.available,
    }));
}

export function toInput(v: VariantDraft): ProductVariantInput {
  return {
    id: v.id,
    sku: v.sku.trim(),
    optionValues: v.optionValues,
    price: v.price ?? 0,
    compareAtPrice: v.compareAtPrice,
    cost: v.cost ?? 0,
    lowStockThreshold: v.lowStockThreshold,
    initialStock: v.id ? undefined : v.initialStock,
  };
}
