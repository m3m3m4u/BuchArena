"use client";
import { MediaImage } from "./media-image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { mediaListSchema, type MediaItem } from "@/lib/schreibwerkstatt/domain/media-library";
import { acceptAttributeForKind, resolveUploadMime, uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import { mediaUploadFailure } from "@/lib/schreibwerkstatt/domain/media-storage";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

type Labels = Dictionary["media"];
export function MediaPickerDialog({ labels, kind, onSelect }: { labels: Labels; kind: MediaItem["kind"]; onSelect: (item: MediaItem) => void }) {
  const [opened, setOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="button button-secondary" type="button" onClick={() => { setOpened(true); dialog.current?.showModal(); }}>{labels.choose}</button>
    <dialog className="media-picker-dialog" ref={dialog} aria-label={labels.choose} onClose={() => setOpened(false)}>
      <header className="editor-overlay-header"><h2>{labels.choose}</h2><button className="text-button" type="button" onClick={() => dialog.current?.close()}>{labels.cancel}</button></header>
      <div className="editor-overlay-body">{opened && <MediaLibrary labels={labels} fixedKind={kind} onSelect={item => { onSelect(item); dialog.current?.close(); }} />}</div>
    </dialog>
  </>;
}
export function MediaPicker({ labels, kind, onSelect }: { labels: Labels; kind: MediaItem["kind"]; onSelect: (item: MediaItem) => void }) {
  const [opened, setOpened] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  return <details className="media-picker" ref={details} onToggle={(event) => setOpened(event.currentTarget.open)}><summary>{labels.choose}</summary>{opened && <MediaLibrary labels={labels} fixedKind={kind} onSelect={(item) => { onSelect(item); if (details.current) details.current.open = false; }} />}</details>;
}
export function MediaLibrary({ labels, fixedKind, onSelect, allowUpload = true }: { labels: Labels; fixedKind?: MediaItem["kind"]; onSelect?: (item: MediaItem) => void; allowUpload?: boolean }) {
  const locale = ("de" as const);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [kind, setKind] = useState(fixedKind ?? "");
  const [query, setQuery] = useState(""); const [search, setSearch] = useState(""); const [archived, setArchived] = useState(false);
  const [pending, setPending] = useState(true); const [error, setError] = useState(""); const [signIn, setSignIn] = useState(false);
  const [renaming, setRenaming] = useState<MediaItem | null>(null); const [name, setName] = useState("");
  const [refresh, setRefresh] = useState(0);
  const load = useCallback((cursor?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams({ archived: archived ? "1" : "0", ...(kind ? { kind } : {}), ...(search ? { q: search } : {}), ...(cursor ? { cursor } : {}) });
    return fetch(`/api/schreibwerkstatt/media?${params}`, { cache: "no-store", signal }).then(async (response) => {
      if (signal?.aborted) return;
      setError(""); setSignIn(false);
      if (response.status === 401 || response.status === 403) { setSignIn(true); setItems([]); setNext(null); return; }
      if (!response.ok) throw new Error();
      const result = mediaListSchema.parse(await response.json());
      if (signal?.aborted) return;
      setItems((current) => cursor ? [...new Map([...current, ...result.items].map((item) => [item.id, item])).values()] : result.items); setNext(result.nextCursor);
    }).catch(() => { if (!signal?.aborted) setError(labels.unavailable); })
      .finally(() => { if (!signal?.aborted) setPending(false); });
  }, [archived, kind, search, labels.unavailable]);
  useEffect(() => { const controller = new AbortController(); void load(undefined, controller.signal); return () => controller.abort(); }, [load, refresh]);
  async function patch(item: MediaItem, changes: { name?: string; archived?: boolean }) {
    setPending(true); setError("");
    try { const response = await fetch(`/api/schreibwerkstatt/media/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...changes, updatedAt: item.updatedAt }) }); if (!response.ok) throw new Error(); setRenaming(null); setRefresh((value) => value + 1); }
    catch { setError(labels.changeFailed); setPending(false); }
  }
  async function upload(file?: File) {
    if (!file || pending) return;
    const mime = resolveUploadMime(file.name, file.type);
    const spec = mime ? uploadTypes[mime] : undefined;
    if (!mime || !spec || (fixedKind && spec.kind !== fixedKind) || file.size === 0 || file.size > spec.maxBytes) { setError(labels.invalidFile); return; }
    setPending(true); setError("");
    try { const response = await fetch("/api/schreibwerkstatt/media", { method: "POST", headers: { "Content-Type": mime, "X-File-Name": encodeURIComponent(file.name) }, body: file }); if (!response.ok) throw mediaUploadFailure(response.status, await response.json().catch(() => null), response.status === 401 || response.status === 403 ? labels.signIn : labels.uploadFailed); setArchived(false); setQuery(""); setSearch(""); setRefresh((value) => value + 1); }
    catch (failure) { setError(failure instanceof Error ? failure.message : labels.uploadFailed); setPending(false); }
  }
  return <section className="media-library" aria-label={labels.title}>
    {!onSelect && <p className="muted">{labels.note}</p>}
    <div className="media-library-controls"><label className="field-label">{labels.search}<input type="search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setSearch(query.trim()); } }} /></label><button type="button" className="button button-secondary" disabled={pending} onClick={() => setSearch(query.trim())}>{labels.search}</button>{!fixedKind && <label className="field-label">{labels.kind}<select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}><option value="">{labels.all}</option>{Object.entries(labels.kinds).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>}{!onSelect && <label className="checkbox-label"><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />{labels.archived}</label>}</div>
    {allowUpload && <label className="field-label">{labels.upload}<input type="file" disabled={pending} accept={acceptAttributeForKind(fixedKind)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} /></label>}
    {signIn && <p><Link href="/auth?redirect=/schreibwerkstatt" className="underlined-link">{labels.signIn}</Link></p>}{error && <p className="form-error" role="alert">{error}</p>}{pending && <p role="status">{labels.loading}</p>}
    {!pending && !signIn && !items.length && <p>{labels.empty}</p>}
    <ul className="media-library-grid">{items.map((item) => {
      const formatTag = (Object.hasOwn(uploadTypes, item.mimeType) ? uploadTypes[item.mimeType as UploadMime].extension : item.name.includes(".") ? item.name.slice(item.name.lastIndexOf(".") + 1) : "").toUpperCase();
      return <li key={item.id}>
      {item.kind === "image" && <MediaImage src={`/api/schreibwerkstatt/media/${item.id}`} width={240} height={160} sizes="(max-width: 40rem) calc(100vw - 4rem), 400px" alt="" />}
      <p className="media-name">{item.name}</p><p className="muted">{formatTag ? `${labels.kinds[item.kind]} (${formatTag})` : labels.kinds[item.kind]} · {(item.sizeBytes / 1024 / 1024).toLocaleString(formatLocale(locale), { maximumFractionDigits: 1 })} MB</p>
      <div className="media-item-actions">{onSelect ? !item.archived && <button className="button button-secondary" type="button" disabled={pending} onClick={() => onSelect(item)}>{labels.use}</button> : <><a href={`/api/schreibwerkstatt/media/${item.id}`} className="underlined-link" target="_blank" rel="noopener noreferrer">{labels.open}</a><button className="text-button" type="button" disabled={pending} onClick={() => { setRenaming(item); setName(item.name); }}>{labels.rename}</button><button className="text-button" type="button" disabled={pending} onClick={() => void patch(item, { archived: !item.archived })}>{item.archived ? labels.restore : labels.archive}</button></>}</div>
      {renaming?.id === item.id && <div className="media-rename"><label className="field-label">{labels.name}<input value={name} maxLength={255} onChange={(event) => setName(event.target.value)} /></label><button className="button button-secondary" disabled={pending || !name.trim()} type="button" onClick={() => void patch(item, { name: name.trim() })}>{labels.save}</button><button className="text-button" type="button" onClick={() => setRenaming(null)}>{labels.cancel}</button></div>}
    </li>;
    })}</ul>
    {next && <button className="button button-secondary" type="button" disabled={pending} onClick={() => void load(next)}>{labels.more}</button>}
  </section>;
}
