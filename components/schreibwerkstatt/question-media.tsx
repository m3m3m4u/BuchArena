"use client";
import { useEffect, useRef, useState } from "react";
import type { QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";
import { isBuiltinExampleAssetUrl } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { mediaUploadFailure } from "@/lib/schreibwerkstatt/domain/media-storage";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { ExternalMedia } from "./external-media";
import { MediaImage } from "./media-image";
import { Icon } from "./icon";

export function resolveQuestionMediaSrc(media?: QuestionMedia): { src: string; external: boolean } | null {
  if (!media) return null;
  if (media.mediaId) return { src: `/api/schreibwerkstatt/media/${media.mediaId}`, external: false };
  if (isBuiltinExampleAssetUrl(media.url)) return { src: media.url, external: false };
  try {
    const url = new URL(media.url);
    if (url.protocol === "https:" && !url.username && !url.password) return { src: url.href, external: true };
  } catch {}
  return null;
}

export function externalMediaHost(media?: QuestionMedia): string | null {
  const resolved = resolveQuestionMediaSrc(media);
  if (!resolved?.external) return null;
  try { return new URL(resolved.src).hostname; } catch { return null; }
}

export function QuestionMediaView({ media }: { media?: QuestionMedia }) {
  const locale = ("de" as const);
  const labels = getDictionary(locale).workshop.quiz.questionMedia;
  const resolved = resolveQuestionMediaSrc(media);
  if (!media || !resolved) return null;
  const content = media.type === "image"
    ? <MediaImage src={resolved.src} alt={media.alt || labels.defaultImageAlt} width={1000} height={700} sizes="(max-width: 36rem) calc(100vw - 2.5rem), 512px" referrerPolicy="no-referrer" />
    : <audio controls preload="none" src={resolved.src}>{labels.audioFallback}</audio>;
  return <div className="question-media">{resolved.external ? <ExternalMedia src={resolved.src}>{content}</ExternalMedia> : content}</div>;
}

function useQuestionMediaUpload(media: QuestionMedia | undefined, onChange: (value: QuestionMedia | undefined) => void) {
  const locale = ("de" as const);
  const labels = getDictionary(locale).workshop.quiz.questionMedia;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const latest = useRef({ media, onChange });
  useEffect(() => { latest.current = { media, onChange }; });
  useEffect(() => () => controller.current?.abort(), []);
  async function upload(file?: File) {
    if (!file || !media || pending) return;
    const allowed = media.type === "image" ? ["image/png", "image/jpeg", "image/webp", "image/gif"] : ["audio/mpeg"];
    const limit = media.type === "image" ? 20_000_000 : 50_000_000;
    if (!allowed.includes(file.type) || file.size === 0 || file.size > limit) { setError(media.type === "image" ? labels.invalidImage : labels.invalidAudio); return; }
    const abort = new AbortController(); controller.current = abort; setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/media", { method: "POST", headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name) }, body: file, signal: abort.signal });
      if (!response.ok) throw mediaUploadFailure(response.status, await response.json().catch(() => null), labels.uploadFailedAuth);
      const result = await response.json();
      if (!abort.signal.aborted && latest.current.media?.type === media.type) latest.current.onChange({ ...latest.current.media, url: "", mediaId: result.id });
    } catch (failure) { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : labels.uploadFailed); }
    finally { if (!abort.signal.aborted) setPending(false); }
  }
  return { pending, error, setError, upload, labels };
}

export function QuestionMediaEditor({ media, onChange, showPreview = true }: { media?: QuestionMedia; onChange: (value: QuestionMedia | undefined) => void; showPreview?: boolean }) {
  const { pending, error, setError, upload, labels } = useQuestionMediaUpload(media, onChange);
  return <div className="question-media-editor">{!media ? <div className="question-media-actions"><span className="small-label">{labels.label}</span><button type="button" className="button button-secondary" onClick={() => { setError(""); onChange({ type: "image", url: "", alt: "" }); }}>{labels.addImage}</button><button type="button" className="button button-secondary" onClick={() => { setError(""); onChange({ type: "audio", url: "", alt: "" }); }}>{labels.addAudio}</button></div> : <div className="question-media-grid"><label className="field-label">{labels.label}<select aria-label={labels.label} value={media.type} disabled={pending} onChange={(event) => { setError(""); onChange(event.target.value ? { type: event.target.value as "image" | "audio", url: "", alt: "" } : undefined); }}><option value="">{labels.none}</option><option value="image">{labels.image}</option><option value="audio">{labels.audio}</option></select></label>
    <label className="field-label">{media.type === "image" ? labels.imageUrl : labels.audioUrl}<input type="url" maxLength={2048} value={media.url} disabled={pending} placeholder="https://…" onChange={(event) => onChange({ ...media, url: event.target.value, mediaId: undefined })} /></label><label className="field-label media-upload">{pending ? labels.uploading : media.type === "image" ? labels.uploadImage : labels.uploadAudio}<input type="file" accept={media.type === "image" ? "image/jpeg,image/png,image/webp,image/gif" : "audio/mpeg,.mp3"} disabled={pending} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} /></label>{media.type === "image" && <label className="field-label">{labels.imageAltLabel}<input aria-label={labels.imageAltAria} value={media.alt} maxLength={1000} onChange={(event) => onChange({ ...media, alt: event.target.value })} /></label>}</div>}
    {media && <>{media.mediaId && <p role="status">{labels.saved}</p>}{error && <p className="form-error" role="alert">{error}</p>}{showPreview && <QuestionMediaView media={media} />}</>}
  </div>;
}

export function ItemMediaSlot({ media, onSelectMedia, onRemoveMedia, label, uploadLabel, removeLabel }: {
  media?: QuestionMedia;
  onSelectMedia: (media: QuestionMedia) => void;
  onRemoveMedia: () => void;
  label: string;
  uploadLabel: string;
  removeLabel: string;
}) {
  const locale = ("de" as const);
  const labels = getDictionary(locale).workshop.quiz.questionMedia;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const onSelectRef = useRef(onSelectMedia);
  useEffect(() => { onSelectRef.current = onSelectMedia; });
  useEffect(() => () => controller.current?.abort(), []);

  async function upload(file?: File) {
    if (!file || pending) return;
    const isAudio = file.type === "audio/mpeg" || file.type === "audio/mp3" || file.name.toLowerCase().endsWith(".mp3");
    const isImage = ["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type);
    if (!isAudio && !isImage) { setError(labels.invalidItemMedia); return; }
    const contentType = isAudio ? "audio/mpeg" : file.type;
    const limit = isAudio ? 50_000_000 : 20_000_000;
    if (file.size === 0 || file.size > limit) { setError(isAudio ? labels.invalidAudio : labels.invalidImage); return; }
    const abort = new AbortController(); controller.current = abort; setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/media", { method: "POST", headers: { "Content-Type": contentType, "X-File-Name": encodeURIComponent(file.name) }, body: file, signal: abort.signal });
      if (!response.ok) throw mediaUploadFailure(response.status, await response.json().catch(() => null), labels.uploadFailedAuth);
      const result = await response.json();
      if (!abort.signal.aborted) onSelectRef.current({ type: isAudio ? "audio" : "image", url: "", mediaId: result.id, alt: "" });
    } catch (failure) { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : labels.uploadFailed); }
    finally { if (!abort.signal.aborted) setPending(false); }
  }

  if (media) {
    const resolved = resolveQuestionMediaSrc(media);
    return <div className="item-media-slot">
      {resolved ? (media.type === "image"
        ? (resolved.external ? <ExternalMedia src={resolved.src}><MediaImage className="item-slot-img" src={resolved.src} alt={media.alt || label} width={200} height={120} sizes="160px" referrerPolicy="no-referrer" /></ExternalMedia> : <MediaImage className="item-slot-img" src={resolved.src} alt={media.alt || label} width={200} height={120} sizes="160px" referrerPolicy="no-referrer" />)
        : (resolved.external ? <ExternalMedia src={resolved.src}><audio controls preload="none" src={resolved.src} /></ExternalMedia> : <audio controls preload="none" src={resolved.src} />)
      ) : <span className="small-label">{media.type === "audio" ? labels.audio : labels.image}</span>}
      <button type="button" className="quiz-remove-item item-media-clear" aria-label={`${label}: ${removeLabel}`} title={removeLabel} onClick={onRemoveMedia}><Icon name="close" /></button>
    </div>;
  }

  return <>
    <label className={`item-media-toggle${pending ? " is-uploading" : ""}`} title={`${label}: ${uploadLabel}`}>
      <Icon name="image" />
      <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,audio/mpeg,.mp3" aria-label={`${label}: ${uploadLabel}`} disabled={pending} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
    </label>
    {error && <p className="item-media-error form-error" role="alert">{error}</p>}
  </>;
}
