"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { checkpointDraft, clearDraftHistory, draftCheckpoints, historyEvent, type DraftCheckpoint } from "@/lib/schreibwerkstatt/draft-history";
import { draftDocumentId, getLinkSnapshot, subscribeLink } from "@/lib/schreibwerkstatt/local-draft-link";
import { parseLocalDraft, type LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { useConfirm } from "./confirmation-overlay";
export function DraftRecovery({ snapshot, onRestore, labels }: { snapshot: string; onRestore: (draft: LocalDraft) => void; labels: Dictionary["workshop"]["history"] }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const confirm = useConfirm();
  const [entries, setEntries] = useState<DraftCheckpoint[]>([]); const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const documentId = draftDocumentId(useSyncExternalStore(subscribeLink, getLinkSnapshot, () => ""));
  useEffect(() => { let active = true; const load = () => { void draftCheckpoints().then((value) => { if (active) setEntries(value); }).catch(() => { if (active) setError(labels.failed); }); }; load(); window.addEventListener(historyEvent, load); return () => { active = false; window.removeEventListener(historyEvent, load); }; }, [labels.failed]);
  const versions = entries.filter((entry) => !entry.documentId || entry.documentId === documentId);
  const normalized = JSON.stringify(parseLocalDraft(snapshot));
  const isCurrent = (entry: DraftCheckpoint) => JSON.stringify(parseLocalDraft(entry.snapshot)) === normalized;
  const selected = versions.find((entry) => entry.id === selectedId) ?? versions.find((entry) => !isCurrent(entry)) ?? versions[0];
  const date = (value: number) => new Intl.DateTimeFormat(formatLocale(locale), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value);
  async function restore(entry: DraftCheckpoint) {
    const draft = parseLocalDraft(entry.snapshot);
    if (!draft) { setError(labels.failed); return; }
    if (!await confirm(labels.confirmRestore.replace("{date}", date(entry.createdAt)), { title: ui.restoreVersionTitle, confirmLabel: ui.restoreVersionConfirm })) return;
    setPending(true); setError(""); setMessage("");
    try { await checkpointDraft(snapshot, true); onRestore(draft); setMessage(labels.restored.replace("{date}", date(entry.createdAt))); }
    catch { setError(labels.failed); }
    finally { setPending(false); }
  }
  return <details className="draft-history"><summary>{labels.title}</summary><div className="draft-history-fields"><p className="muted">{labels.note}</p>
    {versions.length ? <><label className="field-label">{labels.select}<select aria-label={labels.select} value={selected?.id ?? ""} disabled={pending} onChange={(event) => { setSelectedId(event.target.value); setMessage(""); }}>{versions.map((entry) => <option key={entry.id} value={entry.id}>{date(entry.createdAt)} · {entry.title || labels.untitled}{isCurrent(entry) ? ` · ${labels.current}` : ""}</option>)}</select></label><button className="button button-secondary" type="button" disabled={pending || !selected || isCurrent(selected)} onClick={() => { if (selected) void restore(selected); }}>{labels.restore}</button></> : <p>{labels.empty}</p>}
    <div className="draft-history-actions"><button className="text-button" type="button" disabled={pending || !snapshot} onClick={() => void checkpointDraft(snapshot, true).catch(() => setError(labels.failed))}>{labels.checkpoint}</button><button className="text-button" type="button" disabled={pending || !versions.length} onClick={async () => { if (await confirm(labels.confirmClear, { title: ui.clearHistoryTitle, confirmLabel: ui.clearHistoryConfirm })) void clearDraftHistory(documentId).catch(() => setError(labels.failed)); }}>{labels.clear}</button></div>
    {message && <p role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}
  </div></details>;
}
