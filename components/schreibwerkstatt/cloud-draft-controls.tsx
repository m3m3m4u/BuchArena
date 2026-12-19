"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import type { CoverAuthor } from "./generated-course-cover";
import { PublicationControls } from "./publication-controls";
import { useCloudDraft } from "@/lib/schreibwerkstatt/hooks/use-cloud-draft";

export function CloudDraftControls({ draft, onReplace, onCreatorChange, labels, disabled, children }: { draft: LocalDraft; onReplace: (draft: LocalDraft) => void; onCreatorChange?: (creator?: CoverAuthor) => void; labels: Dictionary["account"]; disabled: boolean; children?: ReactNode }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const { accountLoaded, isCreator, user, phase, savedSnapshot, error, pending, message, link, published, drafts, requested, busy, refresh, run, saveNow, load, saveForPublication, startNew } = useCloudDraft({ draft, onReplace, onCreatorChange, labels, disabled });
  return <section id="cloud-draft-save" className="cloud-draft-controls" data-save-state={phase} data-account-loaded={accountLoaded} aria-label={labels.cloudTitle}>
    <h3>{labels.cloudTitle}</h3>
    {accountLoaded && isCreator && <p role="status">{phase === "loading" ? labels.loading : phase === "saving" || phase === "waiting" ? labels.busy : phase === "error" || phase === "conflict" ? labels.localChanges : savedSnapshot === JSON.stringify(draft) ? labels.saved : labels.cloudNote}</p>}
    {!accountLoaded ? <p role="status">{labels.loading}</p> : !user ? <><p>{labels.signInRequired}</p><Link href="/auth?redirect=/schreibwerkstatt" className="underlined-link">{labels.title}</Link>{error && <button className="button button-secondary" type="button" disabled={pending} onClick={() => void run(refresh)}>{ui.retryConnection}</button>}</> : !isCreator ? <><p>{labels.activateNote}</p><button className="button button-secondary" type="button" disabled={pending} onClick={() => void run(async () => { const response = await fetch("/api/schreibwerkstatt/account/creator", { method: "POST" }); if (!response.ok) throw new Error(labels.unavailable); await refresh(); })}>{labels.activate}</button></> : <>
      {phase === "error" && <button className="button button-secondary" type="button" disabled={busy || disabled} onClick={() => void run(saveNow)}>{labels.save}</button>}
      {link && (phase === "conflict" || phase === "error") && <button className="button button-secondary" type="button" disabled={pending} onClick={() => void run(() => load(link.id, true))}>{labels.loadLatest}</button>}
      {link && <PublicationControls key={link.id} id={link.id} revision={link.revision} publication={published ?? null} draft={draft} dirty={savedSnapshot !== JSON.stringify(draft)} disabled={pending || phase === "loading" || disabled || phase === "conflict" || phase === "error"} labels={labels.publication} accountLabels={labels} categories={drafts.flatMap(item => item.publication ? [item.publication.category] : [])} beforePublish={saveForPublication} onChanged={refresh} />}
      {requested && requested !== link?.id && <button className="button button-secondary" type="button" disabled={pending} onClick={() => void run(() => load(requested, true))}>{labels.loadRequested}</button>}
    </>}
    <details className="workshop-more-actions"><summary>{ui.moreActions}</summary><div className="workshop-more-actions-content">
      {isCreator && <><button className="text-button" type="button" disabled={busy || disabled || phase === "conflict" || phase === "error"} onClick={() => void run(saveNow)}>{labels.save}</button><button className="text-button" type="button" disabled={pending || disabled} onClick={startNew}>{labels.saveNew}</button></>}
      {children}
    </div></details>
    {!isCreator && message && <p role="status">{message}</p>}{error && <p role="alert" className="form-error">{error}</p>}
  </section>;
}
