"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";
import { coverImageStyle, defaultCoverCrop, type CoverCrop } from "@/lib/schreibwerkstatt/domain/course-cover";
import { uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import { mediaUploadFailure } from "@/lib/schreibwerkstatt/domain/media-storage";
import { draftDocumentId, getLinkSnapshot } from "@/lib/schreibwerkstatt/local-draft-link";
import type { SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MediaLibrary } from "./media-library";
import { GeneratedCourseCover, type CoverAuthor } from "./generated-course-cover";
import { EditorHelp } from "./editor-help";

type Labels = Dictionary["media"];
export function CoverEditor({ mediaId, crop, title, language, author, labels, onChange }: {
  mediaId?: string; crop?: CoverCrop; title: string; language: SupportedLocale; author?: CoverAuthor; labels: Labels; onChange: (id?: string, crop?: CoverCrop) => void;
}) {
  const t = labels.coverEditor;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const current = useRef(onChange);
  useEffect(() => { current.current = onChange; }, [onChange]);
  useEffect(() => () => controller.current?.abort(), []);
  const titleId = useId();
  async function upload(file?: File) {
    if (!file || pending) return;
    const spec = uploadTypes[file.type as UploadMime];
    if (!spec || spec.kind !== "image" || !file.size || file.size > spec.maxBytes) { setError(t.fileHint); return; }
    setPending(true); setError("");
    const abort = new AbortController(); controller.current = abort;
    const target = draftDocumentId(getLinkSnapshot());
    try {
      const response = await fetch("/api/schreibwerkstatt/media", { method: "POST", headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) }, body: file, signal: abort.signal });
      if (!response.ok) throw mediaUploadFailure(response.status, await response.json().catch(() => null), response.status === 401 || response.status === 403 ? labels.signIn : labels.uploadFailed);
      const value = z.object({ id: z.uuid() }).parse(await response.json());
      if (!abort.signal.aborted && target === draftDocumentId(getLinkSnapshot())) current.current(value.id, defaultCoverCrop);
    } catch (failure) { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : labels.uploadFailed); }
    finally { if (!abort.signal.aborted) setPending(false); }
  }
  return <section className="cover-editor"><div className="editor-help-heading"><h3>{labels.cover}</h3><EditorHelp title={labels.cover}><p>{t.dimensions}</p><p>{t.automatic}</p><p>{t.fileHint}</p><p>{t.cropHint}</p></EditorHelp></div>
    <div className="cover-editor-fields">
      {mediaId ? <CoverCropEditor key={mediaId} mediaId={mediaId} crop={crop ?? defaultCoverCrop} labels={t} onChange={(value) => onChange(mediaId, value)} /> : <div className="automatic-cover-preview"><GeneratedCourseCover title={title} language={language} author={author} /></div>}
      <div className="cover-editor-actions"><button className="button button-secondary" type="button" disabled={pending} onClick={() => fileInput.current?.click()}>{pending ? labels.loading : t.upload}</button><button className="button button-secondary" type="button" disabled={pending} aria-haspopup="dialog" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{t.choose}</button>{mediaId && <button className="text-button" type="button" disabled={pending} onClick={() => onChange()}>{labels.remove}</button>}</div>
      <input ref={fileInput} type="file" hidden aria-label={t.upload} accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
      {pending && <p role="status">{labels.loading}</p>}{error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <dialog className="cover-picker-dialog" ref={dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}><div className="editor-overlay-header"><h2 id={titleId}>{t.choose}</h2><button className="text-button" type="button" onClick={() => dialog.current?.close()}>{t.close}</button></div><div className="editor-overlay-body">{open && <MediaLibrary labels={labels} fixedKind="image" allowUpload={false} onSelect={(item) => { onChange(item.id, defaultCoverCrop); setError(""); dialog.current?.close(); }} />}</div></dialog>
  </section>;
}

function CoverCropEditor({ mediaId, crop, labels, onChange }: { mediaId: string; crop: CoverCrop; labels: Labels["coverEditor"]; onChange: (value: CoverCrop) => void }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  return <div className="cover-crop-editor">
    <div className="cover-crop-preview"><Image className="selected-cover" src={`/api/schreibwerkstatt/media/${mediaId}`} alt={labels.preview} fill unoptimized sizes="(max-width: 58rem) 100vw, 512px" style={coverImageStyle(crop)} onLoad={(event) => { const img = event.currentTarget; setSize({ width: img.naturalWidth, height: img.naturalHeight }); setFailed(false); }} onError={() => setFailed(true)} /></div>
    {size && <p className="muted">{labels.original.replace("{width}", String(size.width)).replace("{height}", String(size.height))}</p>}
    {failed && <p role="alert" className="form-error">{labels.loadFailed}</p>}
    <fieldset className="cover-crop-controls" disabled={!size || failed}><legend>{labels.crop}</legend>
      <label className="field-label">{labels.horizontal}<input type="range" min={0} max={100} step={1} value={crop.x} aria-label={labels.horizontal} onChange={(event) => onChange({ ...crop, x: Number(event.target.value) })} /></label>
      <label className="field-label">{labels.vertical}<input type="range" min={0} max={100} step={1} value={crop.y} aria-label={labels.vertical} onChange={(event) => onChange({ ...crop, y: Number(event.target.value) })} /></label>
      <label className="field-label">{labels.zoom} · {Math.round(crop.zoom * 100)} %<input type="range" min={1} max={3} step={0.05} value={crop.zoom} aria-label={labels.zoom} onChange={(event) => onChange({ ...crop, zoom: Number(event.target.value) })} /></label>
      <button className="text-button" type="button" onClick={() => onChange(defaultCoverCrop)}>{labels.reset}</button>
    </fieldset>
  </div>;
}
