"use client";

import { useId, useRef, useState } from "react";
import type { DraftSummary } from "@/lib/schreibwerkstatt/account-client";
import { forgetDeletedDraft } from "@/lib/schreibwerkstatt/draft-session";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

type OvWithDelete = Dictionary["workshop"]["overview"];

export function DeleteCourseButton({ course, ownerId, ov, untitledLabel, onDeleted, onReload }: {
  course: DraftSummary; ownerId: string; ov: OvWithDelete; untitledLabel: string; onDeleted: () => void; onReload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  // Capture what was confirmed, even when the parent refreshes in the background.
  const selected = useRef(course);
  const del = ov.delete;
  const title = course.title.trim() || untitledLabel;

  async function remove() {
    if (pending || stale) return;
    setPending(true); setError("");
    try {
      const target = selected.current;
      const response = await fetch(`/api/schreibwerkstatt/drafts/${target.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: target.revision, version: target.publication?.version ?? 0 }) });
      if (!response.ok) {
        if (response.status === 409) { setStale(true); throw new Error(del.conflict); }
        if (response.status === 404) setStale(true);
        throw new Error(response.status === 404 ? del.notFound : del.failed);
      }
      forgetDeletedDraft(ownerId, target.id);
      dialog.current?.close(); onDeleted();
    } catch (failure) { setError(failure instanceof Error ? failure.message : del.failed); }
    finally { setPending(false); }
  }
  return <>
    <button className="text-button" type="button" disabled={pending} aria-label={del.buttonAria.replace("{title}", title)} onClick={() => { selected.current = course; setError(""); setStale(false); dialog.current?.showModal(); }}>{del.button}</button>
    <dialog ref={dialog} className="course-delete-dialog" aria-labelledby={titleId} onCancel={event => { if (pending) event.preventDefault(); }}>
      <div className="editor-overlay-header"><h2 id={titleId}>{del.title}</h2><button className="text-button" type="button" disabled={pending} onClick={() => dialog.current?.close()}>{del.cancel}</button></div>
      <div className="editor-overlay-body">
        <p>{del.confirmBody.replace("{title}", title)}</p>
        {course.publication?.status === "published" && <p>{del.publishedNote}</p>}
        <p className="muted">{del.keepDataNote}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="account-actions"><button className="button button-secondary" type="button" disabled={pending} onClick={() => dialog.current?.close()}>{del.keep}</button>{stale ? <button className="button button-primary" type="button" onClick={() => { dialog.current?.close(); onReload(); }}>{del.reload}</button> : <button className="button button-primary" type="button" disabled={pending} onClick={() => void remove()}>{pending ? del.deleting : del.confirm}</button>}</div>
      </div>
    </dialog>
  </>;
}
