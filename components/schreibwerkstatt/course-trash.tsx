"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { fetchAccountUser, type AccountUser } from "@/lib/schreibwerkstatt/account-client";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { CreatorAccessNotice } from "./creator-access-notice";

const trashPageSchema = z.object({
  drafts: z.array(z.object({ id: z.uuid(), title: z.string(), revision: z.number().int().positive(), version: z.number().int().nonnegative(), deletedAt: z.iso.datetime() })),
  total: z.number().int().nonnegative(), nextOffset: z.number().int().nonnegative().nullable(),
});
type TrashPage = z.infer<typeof trashPageSchema>;

export function CourseTrash() {
  const locale = ("de" as const);
  const ov = getDictionary(locale).workshop.overview;
  const trash = ov.trashPage;
  const [user, setUser] = useState<AccountUser | null>(null);
  const [data, setData] = useState<TrashPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [restored, setRestored] = useState<{ id: string; title: string } | null>(null);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const restoring = useRef(false);
  const creator = user?.roles.some(role => role === "creator" || role === "admin");
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError(""); setData(null);
      try {
        const account = await fetchAccountUser(controller.signal);
        if (!active) return;
        setUser(account);
        if (!account?.roles.some(role => role === "creator" || role === "admin")) return;
        const response = await fetch(`/api/schreibwerkstatt/drafts/trash?${new URLSearchParams({ offset: String(offset), limit: "20", q: query.trim() })}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const page = trashPageSchema.parse(await response.json());
        if (!active) return;
        if (!page.drafts.length && offset > 0 && page.total <= offset) { setOffset(Math.max(0, Math.ceil(page.total / 20) - 1) * 20); return; }
        setData(page);
      } catch { if (active) setError(trash.loadError); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [offset, query, retry, trash.loadError]);

  async function restore(course: TrashPage["drafts"][number]) {
    if (restoring.current) return;
    restoring.current = true; setPending(course.id); setError(""); setRestored(null);
    try {
      const response = await fetch(`/api/schreibwerkstatt/drafts/${course.id}/restore`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: course.revision, version: course.version }), signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(response.status === 409 || response.status === 404 ? trash.restoreConflict : trash.restoreError);
      setRestored({ id: course.id, title: course.title || trash.untitled });
      setRetry(value => value + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : trash.restoreFailed); }
    finally { restoring.current = false; setPending(null); }
  }
  return <section className="course-trash" aria-label={trash.ariaLabel}>
    <p>{trash.intro}</p>
    {restored && <p role="status">{trash.restoredStatus.replace("{title}", restored.title)} <Link className="underlined-link" href={`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${restored.id}`} prefetch={false}>{trash.editCourse}</Link></p>}
    {creator && <label className="field-label">{trash.searchLabel}<input type="search" maxLength={200} value={query} disabled={Boolean(pending)} onChange={event => { setLoading(true); setQuery(event.target.value); setOffset(0); }} /></label>}
    {loading ? <p role="status">{trash.loading}</p> : !user && !error ? <p><Link className="underlined-link" href="/auth?redirect=%2Fschreibwerkstatt%2Fwerkstatt%2Fpapierkorb">{trash.signInLink}</Link>{trash.signInSuffix}</p> : !creator && !error ? <CreatorAccessNotice signedIn redirectPath="/schreibwerkstatt/werkstatt/papierkorb" /> : data && <>
      {data.drafts.length ? <ul className="account-draft-list">{data.drafts.map(course => <li key={course.id}><div><h2>{course.title || trash.untitled}</h2><p className="muted">{trash.deletedAt.replace("{date}", new Date(course.deletedAt).toLocaleString(formatLocale(locale)))}</p></div><button className="button button-secondary" type="button" disabled={Boolean(pending)} aria-label={trash.restoreAria.replace("{title}", course.title || trash.untitled)} onClick={() => void restore(course)}>{pending === course.id ? trash.restoring : trash.restore}</button></li>)}</ul> : <p>{query.trim() ? trash.emptyQuery : trash.emptyAll}</p>}
      <nav className="account-actions" aria-label={trash.paginationLabel}><button className="button button-secondary" type="button" disabled={Boolean(pending) || offset === 0} onClick={() => { setLoading(true); setOffset(Math.max(0, offset - 20)); }}>{ov.previous}</button><p>{ov.pageStatus.replace("{total}", String(data.total)).replace("{page}", String(offset / 20 + 1)).replace("{pages}", String(Math.max(1, Math.ceil(data.total / 20))))}</p><button className="button button-secondary" type="button" disabled={Boolean(pending) || data.nextOffset === null} onClick={() => { setLoading(true); setOffset(data.nextOffset!); }}>{ov.next}</button></nav>
    </>}
    {error && <div role="alert" className="form-error"><p>{error}</p><button className="text-button" type="button" disabled={Boolean(pending)} onClick={() => { setLoading(true); setRetry(value => value + 1); }}>{trash.reload}</button></div>}
  </section>;
}
