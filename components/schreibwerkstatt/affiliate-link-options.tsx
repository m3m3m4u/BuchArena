"use client";

import { useEffect, useState, type FormEvent } from "react";
import { affiliateAliasSchema, type AffiliateReport } from "@/lib/schreibwerkstatt/domain/affiliates";
import { filterCourses, type Catalog } from "@/lib/schreibwerkstatt/domain/catalog";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export type AffiliateCourseChoice = { slug: string; title: string; category: string };

export function AffiliateCourseSearch({ selected, onSelect }: { selected: AffiliateCourseChoice | null; onSelect: (course: AffiliateCourseChoice | null) => void }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.affiliates;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AffiliateCourseChoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (selected || query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const params = new URLSearchParams({ query: query.trim(), sort: "title" });
        const response = await fetch(`/api/schreibwerkstatt/catalog?${params}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data: Catalog = await response.json();
        if (!controller.signal.aborted) setResults(filterCourses(data.courses, data.creators, { query: query.trim(), category: "", price: "all", sort: "title" }).slice(0, 8).map(({ slug, title, category }) => ({ slug, title, category })));
      } catch { if (!controller.signal.aborted) setError(t.coursesLoadError); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, selected, retry, t.coursesLoadError]);

  if (selected) return <div className="affiliate-selected-course"><div><strong>{selected.title}</strong><span className="muted">{selected.category}</span></div><button type="button" className="text-button" onClick={() => { onSelect(null); setQuery(""); setResults([]); setError(""); setLoading(false); }}>{t.removeCourse}</button></div>;
  return <div className="affiliate-course-search">
    <label className="field-label">{t.searchCourseLabel}<input type="search" maxLength={200} value={query} placeholder={t.searchCoursePlaceholder} aria-describedby="affiliate-course-search-help" aria-controls="affiliate-course-results" onChange={event => { setQuery(event.target.value); setResults([]); setError(""); setLoading(event.target.value.trim().length >= 2); }} /></label>
    <p className="muted" id="affiliate-course-search-help">{t.searchCourseHelp}</p>
    <div aria-live="polite">{loading && <p role="status">{t.searchingCourses}</p>}{error && <><p className="form-error" role="alert">{error}</p><button type="button" className="text-button" onClick={() => setRetry(value => value + 1)}>{t.retrySearch}</button></>}{!loading && !error && query.trim().length >= 2 && !results.length && <p>{t.noMatchingCourses}</p>}</div>
    <ul id="affiliate-course-results" className="affiliate-course-results" aria-label={t.matchingCoursesAria}>{results.map(course => <li key={course.slug}><button type="button" onClick={() => onSelect(course)}><strong>{course.title}</strong><span className="muted">{course.category}</span></button></li>)}</ul>
    {results.length === 8 && <p className="muted">{t.topEightNote}</p>}
  </div>;
}

export function AffiliateAliasForm({ alias, onSaved }: { alias?: string; onSaved: (report: AffiliateReport) => void }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.affiliates;
  const [name, setName] = useState(alias ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const valid = affiliateAliasSchema.safeParse(name);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid.success || pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/account/affiliates", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ alias: valid.data }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      onSaved(data);
    } catch (failure) { setError(failure instanceof Error ? failure.message : t.aliasSaveError); }
    finally { setPending(false); }
  }
  return <form className="affiliate-alias-form" onSubmit={event => void save(event)} aria-busy={pending}>
    <label className="field-label" htmlFor="affiliate-link-name">{t.aliasLabel}</label>
    <div className="affiliate-alias-controls"><div className="affiliate-alias-input"><span aria-hidden="true">/r/</span><input id="affiliate-link-name" value={name} maxLength={32} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={t.aliasPlaceholder} aria-invalid={Boolean(name) && !valid.success} aria-describedby="affiliate-alias-help" onChange={event => { setName(event.target.value.toLowerCase()); setError(""); }} /></div><button className="button button-secondary" disabled={pending || !valid.success || valid.data === alias}>{pending ? t.saving : t.saveAlias}</button></div>
    <p id="affiliate-alias-help" className="muted">{t.aliasHelp}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
  </form>;
}
