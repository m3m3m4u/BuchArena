import type { CatalogFilters } from "./catalog";

export const initialCatalogFilters: CatalogFilters = { query: "", category: "", price: "all", sort: "selection" };
type SearchValues = { get(name: string): string | null };

export function parseCatalogFilters(params: SearchValues): CatalogFilters {
  const price = params.get("price");
  const sort = params.get("sort");
  return {
    query: (params.get("query") ?? "").slice(0, 200),
    category: (params.get("category") ?? "").slice(0, 100),
    price: price === "free" || price === "paid" ? price : "all",
    sort: sort === "price" || sort === "title" ? sort : "selection",
  };
}

export function catalogFilterParams(filters: CatalogFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of ["query", "category", "price", "sort"] as const) {
    if (filters[key] !== initialCatalogFilters[key]) params.set(key, filters[key]);
  }
  return params;
}

export function catalogPageFilters(params: Record<string, string | string[] | undefined>): CatalogFilters {
  return parseCatalogFilters({ get: key => typeof params[key] === "string" ? params[key] : null });
}
