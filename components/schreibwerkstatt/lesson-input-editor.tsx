"use client";

import { useEffect, useRef, useState } from "react";
import { type LessonInput, type MediaInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { acceptAttributeForKind, resolveUploadMime, uploadTypes } from "@/lib/schreibwerkstatt/domain/media-upload";
import { mediaUploadFailure } from "@/lib/schreibwerkstatt/domain/media-storage";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { RichTextEditor } from "./rich-text-editor";
import { LessonMedia } from "./lesson-media";
import { MediaPicker } from "./media-library";
import { EditorHelp } from "./editor-help";

type Labels = Dictionary["workshop"];

export function LessonInputFields({ block, onChange, labels, mediaLabels, onInvalid }: {
  block: LessonInput; onChange: (block: LessonInput) => void; labels: Labels; mediaLabels: Dictionary["media"]; onInvalid: () => void;
}) {
  const t = labels.inputs;
  return <div className="quiz-question-fields input-block-fields" id={`input-${block.id}`} role="group" aria-label={t.edit}>
    <label className="field-label">{t.blockTitle}<input maxLength={200} value={block.title} onChange={(event) => onChange({ ...block, title: event.target.value })} /></label>
    {block.type === "richText" ? <><p className="field-label editor-content-label">{labels.contentLabel}</p><RichTextEditor document={block.document} inputLabel={labels.contentLabel} labels={labels.format} mediaLabels={mediaLabels} onChange={(document) => onChange({ ...block, document })} onInvalid={onInvalid} /></> : <MediaInputFields block={block} onChange={onChange} labels={t} mediaLabels={mediaLabels} />}
  </div>;
}

function MediaInputFields({ block, onChange, labels, mediaLabels }: { block: MediaInput; onChange: (block: MediaInput) => void; labels: Labels["inputs"]; mediaLabels: Dictionary["media"] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [uploaded, setUploaded] = useState("");
  const controller = useRef<AbortController | null>(null);
  const current = useRef({ block, onChange });
  useEffect(() => { current.current = { block, onChange }; });
  useEffect(() => () => controller.current?.abort(), []);
  async function upload(file?: File) {
    if (!file || pending) return;
    setError(""); setUploaded("");
    const mime = resolveUploadMime(file.name, file.type);
    const spec = mime ? uploadTypes[mime] : null;
    const kind = block.type === "pdf" ? "download" : block.type;
    if (!mime || !spec || spec.kind !== kind || file.size === 0 || file.size > spec.maxBytes) { setError(labels.fileHints[block.type]); return; }
    setPending(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const response = await fetch("/api/schreibwerkstatt/media", { method: "POST", headers: { "Content-Type": mime, "X-File-Name": encodeURIComponent(file.name) }, body: file, signal: abort.signal });
      const result = await response.json();
      if (!response.ok) throw mediaUploadFailure(response.status, result, response.status === 401 || response.status === 403 ? labels.signIn : labels.uploadFailed);
      if (abort.signal.aborted) return;
      const latest = current.current;
      latest.onChange({
        ...latest.block,
        url: "",
        mediaId: result.id,
        ...(latest.block.type === "video" ? { durationSeconds: undefined } : {}),
        ...(latest.block.type === "pdf" ? { fileName: file.name, mimeType: mime } : {}),
      });
      setUploaded(file.name);
    } catch (error) {
      if (!abort.signal.aborted) setError(error instanceof Error ? error.message : labels.uploadFailed);
    } finally { if (!abort.signal.aborted) setPending(false); }
  }
  return <>
    <div className="editor-field-with-help"><label className="field-label"><span>{labels.urlLabels[block.type]}</span><input type="url" inputMode="url" maxLength={2048} value={block.url} disabled={pending} placeholder="https://…" onChange={(event) => { const url = event.target.value; onChange({ ...block, url, mediaId: undefined, ...(block.type === "video" ? { durationSeconds: undefined } : {}), ...(block.type === "pdf" ? { fileName: undefined, mimeType: undefined } : {}) }); }} /></label><EditorHelp title={labels.types[block.type]}><p>{block.type === "video" ? labels.videoHint : labels.linkHint}</p><p>{labels.fileHints[block.type]} {labels.uploadSignIn}</p></EditorHelp></div>
    <label className={`field-label media-upload ${block.type === "video" ? "video-upload" : ""}`}>{pending ? labels.uploading : labels.uploadLabels[block.type]}<input type="file" accept={acceptAttributeForKind(block.type === "pdf" ? "download" : block.type)} disabled={pending} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} /></label>
    {block.mediaId && <p role="status">{uploaded ? labels.uploadedLabels[block.type].replace("{name}", uploaded) : block.type === "pdf" && block.fileName ? labels.uploadedLabels.pdf.replace("{name}", block.fileName) : labels.storedMedia}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <MediaPicker labels={mediaLabels} kind={block.type === "pdf" ? "download" : block.type} onSelect={(item) => { onChange({ ...block, url: "", mediaId: item.id, ...(block.type === "video" ? { durationSeconds: undefined } : {}), ...(block.type === "pdf" ? { fileName: item.name, mimeType: item.mimeType } : {}) }); setUploaded(item.name); }} />
    {block.type === "image" && <><label className="field-label">{labels.alt}<input value={block.alt} maxLength={1000} onChange={(event) => onChange({ ...block, alt: event.target.value })} /></label><label className="field-label">{labels.caption}<input value={block.caption} maxLength={2000} onChange={(event) => onChange({ ...block, caption: event.target.value })} /></label></>}
    {block.type === "pdf" && <label className="field-label">{labels.pdfDescription}<textarea rows={3} maxLength={2000} value={block.description} onChange={(event) => onChange({ ...block, description: event.target.value })} /></label>}
    <LessonMedia block={block} labels={{ video: labels.types.video, videoFallback: labels.videoFallback, transcript: labels.transcript, openPdf: labels.openPdf, downloadPdf: labels.downloadPdf, youtube: labels.youtube }} onDuration={seconds => {
      const latest = current.current;
      if (latest.block.type === "video" && latest.block.url === block.url && latest.block.mediaId === block.mediaId && latest.block.durationSeconds !== seconds) latest.onChange({ ...latest.block, durationSeconds: seconds });
    }} />
    {block.type === "video" && <label className="field-label">{labels.transcript}<textarea aria-label={labels.transcript} rows={4} maxLength={100000} value={block.transcript} onChange={(event) => onChange({ ...block, transcript: event.target.value })} /></label>}
  </>;
}
