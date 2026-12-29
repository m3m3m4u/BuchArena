import { MediaImage } from "./media-image";
import { isBuiltinExampleAssetUrl, isMediaUrl, type MediaInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LessonVideo } from "./lesson-video";
import { YouTubeVideo } from "./youtube-video";
import { videoSource } from "@/lib/schreibwerkstatt/domain/video-source";
import { ExternalMedia } from "./external-media";
import { LatexText } from "./latex-text";

function inferFileName(block: Extract<MediaInput, { type: "pdf" }>): string {
  if (block.fileName?.trim()) return block.fileName.trim();
  if (!block.url) return "";
  try {
    const pathname = new URL(block.url).pathname;
    const base = pathname.slice(pathname.lastIndexOf("/") + 1);
    return decodeURIComponent(base).trim();
  } catch {
    return "";
  }
}

function inferExtension(fileName: string, mimeType?: string): string {
  const normalizedMime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (normalizedMime && Object.hasOwn(uploadTypes, normalizedMime)) {
    return uploadTypes[normalizedMime as UploadMime].extension.toUpperCase();
  }
  const dot = fileName.lastIndexOf(".");
  if (dot >= 0 && dot < fileName.length - 1) {
    return fileName.slice(dot + 1).trim().toUpperCase().slice(0, 10);
  }
  return "";
}

export function LessonMedia({ block, labels, position, onPosition, onDuration }: {
  block: MediaInput; labels: Pick<Dictionary["player"], "video" | "videoFallback" | "transcript" | "openPdf" | "downloadPdf" | "youtube">; position?: number; onPosition?: (id: string, seconds: number) => void; onDuration?: (seconds: number) => void;
}) {
  const src = block.mediaId ? `/api/schreibwerkstatt/media/${block.mediaId}` : isMediaUrl(block.url) ? block.url : "";
  if (!src) return null;
  const isInternalAsset = Boolean(block.mediaId) || isBuiltinExampleAssetUrl(src);
  if (block.type === "image") {
    const image = <figure className="lesson-image"><MediaImage src={src} width={1200} height={800} sizes="(max-width: 46rem) calc(100vw - 2.5rem), 672px" alt={block.alt} referrerPolicy="no-referrer" />{block.caption && <figcaption><LatexText>{block.caption}</LatexText></figcaption>}</figure>;
    return isInternalAsset ? image : <ExternalMedia src={src}>{image}</ExternalMedia>;
  }
  if (block.type === "pdf") {
    const displayName = inferFileName(block);
    const ext = inferExtension(displayName, block.mimeType);
    const normalizedMime = (block.mimeType ?? "").split(";")[0].trim().toLowerCase();
    const isAudio = normalizedMime === "audio/mpeg" || normalizedMime === "audio/wav" || normalizedMime === "audio/mp4" || ["MP3", "WAV", "M4A"].includes(ext);
    const isPdf = normalizedMime === "application/pdf" || ext === "PDF" || (Boolean(block.mediaId) && !normalizedMime && !ext);
    const downloadHref = block.mediaId ? `${src}?download=1` : src;
    const externalProps = isInternalAsset ? {} : { target: "_blank" as const, rel: "noopener noreferrer" };

    return (
      <div className="lesson-document">
        {block.description && <p className="preserve-lines"><LatexText>{block.description}</LatexText></p>}
        {displayName && (
          <p className="lesson-document-file">
            <strong>{displayName}</strong>
            {ext && <span className="lesson-document-badge">{ext}</span>}
          </p>
        )}
        {isAudio && (
          <audio controls preload="metadata" src={src} aria-label={block.title || displayName || "Audio"} />
        )}
        <div className="document-actions">
          {isPdf ? (
            <>
              <a className="button button-secondary" href={src} target="_blank" rel="noopener noreferrer">{labels.openPdf}</a>
              <a className="underlined-link" href={downloadHref} download={displayName || undefined} {...externalProps}>{labels.downloadPdf}</a>
            </>
          ) : (
            <a className={isAudio ? "underlined-link" : "button button-primary"} href={downloadHref} download={displayName || undefined} {...externalProps}>{labels.downloadPdf}</a>
          )}
        </div>
      </div>
    );
  }
  const source = block.mediaId ? null : videoSource(block.url);
  if (!block.mediaId && !source) return null;
  const file = <LessonVideo key={src} id={block.id} src={src} label={block.title || labels.video} fallback={labels.videoFallback} position={position} onPosition={onPosition} onDuration={onDuration} />;
  return <>{source?.provider === "youtube" ? <YouTubeVideo key={`${block.id}-${source.videoId}-${source.start}`} id={block.id} videoId={source.videoId} start={source.start} position={position} title={block.title || labels.video} labels={labels.youtube} onPosition={onPosition} /> : isInternalAsset ? file : <ExternalMedia src={src}>{file}</ExternalMedia>}{block.transcript && <details className="video-transcript"><summary>{labels.transcript}</summary><p><LatexText>{block.transcript}</LatexText></p></details>}</>;
}
