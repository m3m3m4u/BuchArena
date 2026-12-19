"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import { canonicalCategory, categorySuggestions } from "@/lib/schreibwerkstatt/domain/category-suggestions";
import { publicationIssues, type PublicationInfo } from "@/lib/schreibwerkstatt/domain/publication";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function PublicationControls({ id, revision, publication, draft, dirty, disabled, labels, accountLabels, categories = [], beforePublish, onChanged }: {
  id: string; revision: number; publication: PublicationInfo | null; draft: LocalDraft; dirty: boolean; disabled: boolean;
  labels: Dictionary["account"]["publication"]; accountLabels: Dictionary["account"];
  categories?: readonly string[];
  beforePublish: () => Promise<{ revision: number; draft: LocalDraft }>; onChanged: () => Promise<void>;
}) {
  const [category, setCategory] = useState(publication?.category ?? "");
  const [publicCategories, setPublicCategories] = useState<string[]>([]);
  const categoryListId = useId();
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/schreibwerkstatt/categories", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const result = z.object({ categories: z.array(z.string().max(100)).max(10000) }).parse(await response.json());
      if (!controller.signal.aborted) setPublicCategories(result.categories);
    }).catch(() => { /* A subject can still be entered when suggestions are unavailable. */ });
    return () => controller.abort();
  }, []);
  const suggestions = categorySuggestions([...(publication ? [publication.category] : []), ...publicCategories, ...categories]);
  const selectedCategory = canonicalCategory(category, suggestions);
  const [attempted, setAttempted] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; snapshot: string } | null>(null);
  const [error, setError] = useState("");
  const settingsRef = useRef<HTMLDetailsElement>(null);
  const submitting = useRef(false);
  const version = publication?.version ?? 0;
  const snapshot = JSON.stringify({ draft, category });
  const issues = publicationIssues(draft);
  const ready = !issues.length && Boolean(category.trim());
  const blocked = pending || disabled;
  const live = publication?.status === "published";
  const updateNeeded = live && (dirty || publication.sourceRevision !== revision || selectedCategory !== publication.category);
  async function submit(withdraw = false) {
    if (blocked || submitting.current) return;
    setError(""); setMessage(null);
    if (!withdraw) {
      setAttempted(true);
      if (!ready) { if (!category.trim() && settingsRef.current) settingsRef.current.open = true; return; }
    }
    submitting.current = true; setPending(true);
    try {
      // Save first and use its returned revision, rather than the revision from the last render.
      const saved = withdraw ? null : await beforePublish();
      if (saved && publicationIssues(saved.draft).length) throw new Error(labels.incomplete);
      const response = await fetch(`/api/schreibwerkstatt/drafts/${id}/publication`, { method: withdraw ? "DELETE" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(withdraw ? { version } : { revision: saved!.revision, version, category: selectedCategory }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || accountLabels.unavailable);
      await onChanged(); setAttempted(false); setWithdrawing(false);
      if (settingsRef.current) settingsRef.current.open = false;
      setMessage({ text: withdraw ? labels.withdrawn : live ? labels.updateSuccess : labels.success, snapshot });
    } catch (error) { setError(error instanceof Error ? error.message : accountLabels.unavailable); }
    finally { submitting.current = false; setPending(false); }
  }
  const categoryField = <label className="field-label">{labels.category}<input list={categoryListId} autoComplete="off" value={category} maxLength={100} placeholder={labels.categoryPlaceholder} disabled={blocked} onChange={(event) => setCategory(event.target.value)} onBlur={() => setCategory(selectedCategory)} /><datalist id={categoryListId}>{suggestions.map(name => <option key={name} value={name} />)}</datalist></label>;
  return <section className="publication-controls" aria-label={labels.title}>
    <div className="publication-heading">
      <span className={`publication-status${updateNeeded ? " publication-status-pending" : ""}`}>{updateNeeded ? labels.updatePending : live ? labels.published : publication ? labels.archived : labels.private}</span>
      {live && <Link href={`/schreibwerkstatt/kurse/${publication.slug}`} className="underlined-link" prefetch={false}>{labels.open}</Link>}
    </div>
    {updateNeeded && <p className="publication-update-notice">{labels.newerDraft}</p>}
    {!publication && categoryField}
    {!live && <p className="publication-hint">{labels.note}</p>}
    {(!live || updateNeeded) && <button type="button" className="button button-primary" disabled={blocked} onClick={() => void submit()}>{pending ? accountLabels.busy : live ? labels.update : labels.confirm}</button>}
    {attempted && !ready && <div className="publication-review" role="alert">
      <p><strong>{labels.incomplete}</strong></p>
      <ul>{!category.trim() && <li>{labels.categoryMissing}</li>}{issues.slice(0, 30).map((issue, index) => <li key={index}>{labels.issues[issue.code].replace("{lesson}", String(issue.lesson)).replace("{question}", String(issue.question))}</li>)}</ul>
    </div>}
    {publication && <details className="publication-settings" ref={settingsRef}>
      <summary>{labels.settings}</summary>
      <div className="publication-fields">
        {categoryField}
        <p className="publication-hint">{labels.scope}</p>
        {live && (withdrawing ? <div className="publication-review"><p>{labels.withdrawNote}</p><div className="publication-actions"><button type="button" className="text-button" disabled={blocked} onClick={() => void submit(true)}>{labels.confirmWithdraw}</button><button type="button" className="text-button" disabled={blocked} onClick={() => setWithdrawing(false)}>{labels.cancel}</button></div></div> : <button className="text-button" type="button" disabled={blocked} onClick={() => setWithdrawing(true)}>{labels.withdraw}</button>)}
      </div>
    </details>}
    {message?.snapshot === snapshot && <p role="status">{message.text}</p>}{error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}
