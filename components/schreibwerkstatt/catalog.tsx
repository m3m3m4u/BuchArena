"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { filterCourses, type Catalog, type CatalogFilters, type PublicCourse, type PublicCreator } from "@/lib/schreibwerkstatt/domain/catalog";
import { catalogFilterParams, initialCatalogFilters, parseCatalogFilters } from "@/lib/schreibwerkstatt/domain/catalog-filters";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import type { Locale } from "@/lib/schreibwerkstatt/i18n/config";
import { CourseCard } from "./course-card";
import { Icon } from "./icon";

const initialFilters = initialCatalogFilters;

export function CatalogBrowser({ courses: initialCourses, creators: initialCreators, labels, page, creatorSlug, locale, initialFilters: loadedFilters = initialFilters }: {
  courses: PublicCourse[]; creators: PublicCreator[];
  labels: Pick<Dictionary, "catalog" | "artwork">;
  page?: Catalog; creatorSlug?: string; locale?: Locale;
  initialFilters?: CatalogFilters;
}) {
  const storedLocale = ("de" as const);
  const activeLocale = locale ?? storedLocale;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseCatalogFilters(searchParams), [searchParams]);
  const filterKey = catalogFilterParams(filters).toString();
  function setFilters(next: CatalogFilters) {
    const params = new URLSearchParams(searchParams);
    for (const key of ["query", "category", "price", "sort"]) params.delete(key);
    for (const [key, value] of catalogFilterParams(next)) params.set(key, value);
    const query = params.toString();
    window.history.replaceState(null, "", `${pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  }
  const [data, setData] = useState<Catalog>(page ?? { mode: "demo", courses: initialCourses, creators: initialCreators });
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null);
  const selectionSeed = useRef(page?.selectionSeed);
  const [loadedKey, setLoadedKey] = useState<string | null>(() => catalogFilterParams(loadedFilters).toString());
  const courses = data.courses; const creators = data.creators;
  const live = data.mode === "live";
  useEffect(() => {
    if (!live) return;
    if (loadedKey === filterKey) return;
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    const timer = setTimeout(() => {
      setPending(true); setError("");
      const params = new URLSearchParams({ ...filters, language: activeLocale, ...(selectionSeed.current ? { selectionSeed: selectionSeed.current } : {}), ...(creatorSlug ? { creatorSlug } : {}) });
      void fetch(`/api/schreibwerkstatt/catalog?${params}`, { cache: "no-store", signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error(); const value = await response.json(); if (!controller.signal.aborted) { selectionSeed.current = value.selectionSeed; setLoadedKey(filterKey); setData(value); } }).catch(() => { if (!controller.signal.aborted) setError(labels.catalog.unavailableDescription); }).finally(() => { if (request.current === controller) setPending(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filters, filterKey, loadedKey, live, creatorSlug, activeLocale, labels.catalog.unavailableDescription, retry]);
  useEffect(() => () => request.current?.abort(), []);
  async function more() {
    if (pending || loadedKey !== filterKey || data.nextOffset == null) return; request.current?.abort(); const controller = new AbortController(); request.current = controller; setPending(true); setError("");
    try { const params = new URLSearchParams({ ...filters, language: activeLocale, offset: String(data.nextOffset), ...(selectionSeed.current ? { selectionSeed: selectionSeed.current } : {}), ...(creatorSlug ? { creatorSlug } : {}) }); const response = await fetch(`/api/schreibwerkstatt/catalog?${params}`, { cache: "no-store", signal: controller.signal }); if (!response.ok) throw new Error(); const value: Catalog = await response.json(); if (!controller.signal.aborted) setData((current) => ({ ...value, courses: [...new Map([...current.courses, ...value.courses].map((item) => [item.id, item])).values()], creators: [...new Map([...current.creators, ...value.creators].map((item) => [item.id, item])).values()] })); }
    catch { if (!controller.signal.aborted) setError(labels.catalog.unavailableDescription); } finally { if (!controller.signal.aborted) setPending(false); }
  }
  const categories = useMemo(() => data.categories?.map((item) => item.name).filter(Boolean) ?? [...new Set(courses.map((course) => course.category))].filter(Boolean), [courses, data.categories]);
  const visible = useMemo(() => filterCourses(courses, creators, filters, activeLocale), [courses, creators, filters, activeLocale]);
  const t = labels.catalog;
  const catalogEmpty = live ? (data.categories?.reduce((sum, item) => sum + item.count, 0) ?? courses.length) === 0 : courses.length === 0;
  const hasFilters = filterKey !== "";

  return (
    <div className="catalog-browser">
      <aside className="catalog-sidebar">
        <h3 className="small-label">{t.themes}</h3>
        <div className="category-list">
          <button type="button" className={filters.category === "" ? "is-active" : ""} aria-pressed={filters.category === ""} onClick={() => setFilters({ ...filters, category: "" })}>{t.all}<span>{data.categories?.reduce((sum, item) => sum + item.count, 0) ?? courses.length}</span></button>
          {categories.map((category) => <button key={category} type="button" className={filters.category === category ? "is-active" : ""} aria-pressed={filters.category === category} onClick={() => setFilters({ ...filters, category })}>{category}<span>{data.categories?.find((item) => item.name === category)?.count ?? courses.filter((course) => course.category === category).length}</span></button>)}
        </div>
        <label className="field-label sidebar-price">{t.priceLabel}<span className="select-wrap"><select aria-label={t.priceLabel} value={filters.price} onChange={(event) => setFilters({ ...filters, price: event.target.value as CatalogFilters["price"] })}><option value="all">{t.allPrices}</option><option value="free">{t.free}</option><option value="paid">{t.paid}</option></select></span></label>
      </aside>
      <div className="catalog-results" aria-busy={pending || (live && loadedKey !== filterKey && !error)}>
        <div className="catalog-tools">
          <form className="search-field" role="search" onSubmit={(event) => event.preventDefault()}>
            <Icon name="search" />
            <label htmlFor="course-search" className="sr-only">{t.searchLabel}</label>
            <input id="course-search" type="search" maxLength={200} placeholder={t.searchPlaceholder} value={filters.query} onChange={(event) => setFilters({ ...filters, query: event.target.value })} />
          </form>
          <label className="sort-control"><span className="sr-only">{t.sortLabel}</span><span className="select-wrap"><select aria-label={t.sortLabel} value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value as CatalogFilters["sort"] })}><option value="selection">{t.sortSelection}</option><option value="price">{t.sortPrice}</option><option value="title">{t.sortTitle}</option></select></span></label>
        </div>
        <div className="results-caption"><p aria-live="polite" role="status">{(live ? data.total : visible.length) === 1 ? t.countOne : t.count.replace("{count}", String(live ? data.total ?? visible.length : visible.length))}{pending && ` · ${t.loading}`}</p>{hasFilters && <button className="text-button" type="button" onClick={() => setFilters(initialFilters)}>{t.clear}<Icon name="close" /></button>}</div>
        {error && <div className="form-error" role="alert"><p>{error}</p><button className="text-button" type="button" onClick={() => { setLoadedKey(null); setRetry(value => value + 1); }}>{t.retry}</button></div>}
        {visible.length > 0 ? <div className="course-grid">{visible.map((course) => <CourseCard key={course.id} course={course} creator={creators.find((creator) => creator.id === course.creatorId)} labels={labels} locale={activeLocale} />)}</div> : <div className="catalog-empty"><h3>{catalogEmpty ? t.empty : t.noResults}</h3><p>{catalogEmpty ? t.emptyDescription : t.noResultsDescription}</p>{hasFilters && <button type="button" className="button button-secondary" onClick={() => setFilters(initialFilters)}>{t.clear}</button>}</div>}
        {data.nextOffset != null && <button type="button" className="button button-secondary" disabled={pending || (live && loadedKey !== filterKey)} onClick={() => void more()}>{t.more}</button>}
      </div>
    </div>
  );
}
