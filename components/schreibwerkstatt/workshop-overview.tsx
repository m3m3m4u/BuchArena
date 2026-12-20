"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { fetchAccountSnapshot, fetchDraftPage, type AccountUser, type DraftSummary, type DraftCounts } from "@/lib/schreibwerkstatt/account-client";
import { parseLocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { getLinkSnapshot, parseDraftLink } from "@/lib/schreibwerkstatt/local-draft-link";
import { getTabSnapshot } from "@/lib/schreibwerkstatt/draft-session";
import { DeleteCourseButton } from "./delete-course-button";
import { AccountSections } from "./account-sections";
import { OfferManager } from "./offers";
import { VoucherManager } from "./voucher-manager";
import { CreatorAccessNotice } from "./creator-access-notice";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";

type Status = "working" | "published" | "archived";
function statusOf(draft: DraftSummary): Status {
  if (draft.publication?.status === "archived") return "archived";
  return draft.publication?.status === "published" ? "published" : "working";
}
function hasUnpublishedChanges(draft: DraftSummary): boolean {
  return draft.publication?.status === "published" && draft.publication.sourceRevision !== draft.revision;
}

export function WorkshopOverview({ labels }: { labels: Dictionary["account"] }) {
  const router = useRouter();
  const locale = ("de" as const);
  const ov = getDictionary(locale).workshop.overview;
  const [user, setUser] = useState<AccountUser | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<DraftCounts>({ all: 0, working: 0, published: 0, archived: 0 });
  const [local, setLocal] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [offersOpen, setOffersOpen] = useState(false);
  const [vouchersOpen, setVouchersOpen] = useState(false);
  const creator = Boolean(user?.roles.some(role => role === "creator" || role === "admin"));
  const ownerId = user?.id;

  useEffect(() => {
    const controller = new AbortController();
    void fetchAccountSnapshot({ drafts: false, signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setUser(result.user); setDrafts(result.drafts); setError("");
      try {
        const link = parseDraftLink(getLinkSnapshot());
        const draft = parseLocalDraft(getTabSnapshot());
        const belongsHere = !link || link.ownerUserId === result.user?.id;
        if (draft && belongsHere && !link && (draft.title.trim() || draft.lessons.length)) setLocal(draft.title || labels.untitled);
        else setLocal(null);
      } catch { /* Account drafts remain available when local storage is blocked. */ }
    }).catch(() => { if (!controller.signal.aborted) setError(labels.unavailable); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [labels.unavailable, labels.untitled, retry]);

  useEffect(() => {
    if (!ownerId || !creator) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError("");
      void fetchDraftPage({ offset: page * 20, limit: 20, q: query, status: filter, language: locale, signal: controller.signal }).then(result => {
        if (controller.signal.aborted) return;
        if (page > 0 && page * 20 >= result.total) { setPage(Math.max(0, Math.ceil(result.total / 20) - 1)); return; }
        setDrafts(result.drafts); setTotal(result.total); setCounts(result.counts);
      }).catch(() => { if (!controller.signal.aborted) { setDrafts([]); setError(labels.unavailable); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, query ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [ownerId, creator, page, query, filter, locale, retry, labels.unavailable]);

  async function newCourse() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { startNewDraft } = await import("./draft-workshop");
      await startNewDraft(locale);
      router.push("/schreibwerkstatt/werkstatt/bearbeiten");
    } catch { setError(ov.prepareError); }
    finally { setBusy(false); }
  }
  if (user?.managedStudent) return <section className="workshop-overview"><AccountSections active="courses" creator={false} managedStudent ov={ov} /><p>{ov.managedPrefix} <Link className="underlined-link" href="/schreibwerkstatt/konto/lernen">{ov.managedLink}</Link>.</p></section>;
  return <section className="workshop-overview" aria-label={ov.ariaLabel}>
    {user && <AccountSections active="courses" creator={creator} ov={ov} />}
    {loading ? <p role="status">{ov.loading}</p> : !user || !creator ? (
      !error && <CreatorAccessNotice signedIn={Boolean(user)} redirectPath="/schreibwerkstatt/werkstatt" />
    ) : <>
      <div className="draft-list-heading"><h2>{ov.title}</h2><button className="button button-primary" type="button" disabled={loading || busy || Boolean(error)} onClick={() => void newCourse()}>{busy ? ov.preparing : ov.newCourse}</button></div>
      <p><Link className="underlined-link" href="/schreibwerkstatt/werkstatt/papierkorb">{ov.trash}</Link></p>
      <ul className="account-draft-list workshop-course-list" aria-label="Beispielkurs mit allen Formaten">
        <li>
          <div>
            <div className="workshop-course-status">
              <span className="course-status-badge status-working">Vorlage · nicht buchbar</span>
            </div>
            <h3>
              <Link href="/schreibwerkstatt/beispielkurs" prefetch={false}>
                Beispielkurs: So einfach baust du deinen eigenen Kurs
              </Link>
            </h3>
            <p className="muted">
              Schau dir in Ruhe an, wie Texte, Bilder, Videos, Downloads und alle 13 Übungsarten für deine Teilnehmenden aussehen.
            </p>
          </div>
          <div className="account-actions">
            <Link className="button button-secondary" href="/schreibwerkstatt/beispielkurs" prefetch={false}>
              Beispielkurs ansehen
            </Link>
          </div>
        </li>
      </ul>
      <label className="field-label">{ov.searchLabel}<input type="search" maxLength={200} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
      <div className="workshop-filters" role="group" aria-label={ov.filterLabel}><button type="button" aria-pressed={filter === "all"} onClick={() => { setFilter("all"); setPage(0); }}>{ov.filterAll.replace("{count}", String(counts.all))}</button>{(["working", "published", "archived"] as const).map(status => <button key={status} type="button" aria-pressed={filter === status} onClick={() => { setFilter(status); setPage(0); }}>{ov.status[status]} ({counts[status]})</button>)}</div>
      {drafts.length ? <ul className="account-draft-list workshop-course-list">{drafts.map(draft => <li key={draft.id}><div><div className="workshop-course-status"><span className={`course-status-badge status-${statusOf(draft)}`}>{statusOf(draft) === "working" ? ov.status.workingBadge : ov.status[statusOf(draft)]}</span>{hasUnpublishedChanges(draft) && <span className="course-status-badge status-working" title={ov.status.changesPendingTitle}>{ov.status.changesPending}</span>}</div><h3><Link href={`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${draft.id}`} prefetch={false}>{draft.title || labels.untitled}</Link></h3><p className="muted">{labels.savedAt.replace("{date}", new Date(draft.updatedAt).toLocaleString(formatLocale(locale)))}</p></div><div className="account-actions"><Link className="button button-secondary" href={`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${draft.id}`} prefetch={false}>{ov.edit}</Link>{draft.publication?.status === "published" && <Link className="underlined-link" href={`/schreibwerkstatt/kurse/${draft.publication.slug}`} prefetch={false}>{ov.viewCourse}</Link>}<DeleteCourseButton course={draft} ownerId={user.id} ov={ov} untitledLabel={labels.untitled} onDeleted={() => { setLoading(true); setRetry(value => value + 1); }} onReload={() => { setLoading(true); setRetry(value => value + 1); }} /></div></li>)}</ul> : !error && <p className="draft-empty">{counts.all ? ov.emptyFiltered : ov.emptyAll}</p>}
      {local && <section className="workshop-local-draft"><h3>{ov.localDraft}</h3><p>{local}</p><Link className="underlined-link" href="/schreibwerkstatt/werkstatt/bearbeiten">{ov.continueDraft}</Link></section>}
      <nav className="account-actions" aria-label={ov.paginationLabel}><button className="button button-secondary" type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{ov.previous}</button><p role="status">{ov.pageStatus.replace("{total}", String(total)).replace("{page}", String(page + 1)).replace("{pages}", String(Math.max(1, Math.ceil(total / 20))))}</p><button className="button button-secondary" type="button" disabled={(page + 1) * 20 >= total} onClick={() => setPage(page + 1)}>{ov.next}</button></nav>
      <details className="workshop-bundles" open={offersOpen} onToggle={event => setOffersOpen(event.currentTarget.open)}><summary>{ov.manageBundles}</summary>{offersOpen && <OfferManager labels={getDictionary(locale).sales} />}</details>
      <details className="workshop-bundles" open={vouchersOpen} onToggle={event => setVouchersOpen(event.currentTarget.open)}><summary>Geschenk- &amp; Gutscheincodes verwalten</summary>{vouchersOpen && <VoucherManager />}</details>
    </>}
    {error && <div className="form-error" role="alert"><p>{error}</p><div className="account-actions"><button className="text-button" type="button" disabled={busy} onClick={() => { setLoading(true); setRetry(value => value + 1); }}>{ov.reload}</button>{creator && <Link className="underlined-link" href="/schreibwerkstatt/werkstatt/bearbeiten">{ov.openLocalDraft}</Link>}</div></div>}
  </section>;
}
