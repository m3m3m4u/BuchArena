import { MediaImage } from "./media-image";
import { isMediaUrl, type MediaInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LessonVideo } from "./lesson-video";
import { YouTubeVideo } from "./youtube-video";
import { videoSource } from "@/lib/schreibwerkstatt/domain/video-source";
import { ExternalMedia } from "./external-media";
import { LatexText } from "./latex-text";

export function LessonMedia({ block, labels, position, onPosition, onDuration }: {
  block: MediaInput; labels: Pick<Dictionary["player"], "video" | "videoFallback" | "transcript" | "openPdf" | "downloadPdf" | "youtube">; position?: number; onPosition?: (id: string, seconds: number) => void; onDuration?: (seconds: number) => void;
}) {
  const src = block.mediaId ? `/api/schreibwerkstatt/media/${block.mediaId}` : isMediaUrl(block.url) ? block.url : "";
  if (!src) return null;
  if (block.type === "image") {
    const image = <figure className="lesson-image"><MediaImage src={src} width={1200} height={800} sizes="(max-width: 46rem) calc(100vw - 2.5rem), 672px" alt={block.alt} referrerPolicy="no-referrer" />{block.caption && <figcaption><LatexText>{block.caption}</LatexText></figcaption>}</figure>;
    return block.mediaId ? image : <ExternalMedia src={src}>{image}</ExternalMedia>;
  }
  if (block.type === "pdf") return <div className="lesson-document">{block.description && <p className="preserve-lines"><LatexText>{block.description}</LatexText></p>}<div className="document-actions"><a className="button button-secondary" href={src} target="_blank" rel="noopener noreferrer">{labels.openPdf}</a><a className="underlined-link" href={block.mediaId ? `${src}?download=1` : src} download>{labels.downloadPdf}</a></div></div>;
  const source = block.mediaId ? null : videoSource(block.url);
  if (!block.mediaId && !source) return null;
  const file = <LessonVideo key={src} id={block.id} src={src} label={block.title || labels.video} fallback={labels.videoFallback} position={position} onPosition={onPosition} onDuration={onDuration} />;
  return <>{source?.provider === "youtube" ? <YouTubeVideo key={`${block.id}-${source.videoId}-${source.start}`} id={block.id} videoId={source.videoId} start={source.start} position={position} title={block.title || labels.video} labels={labels.youtube} onPosition={onPosition} /> : block.mediaId ? file : <ExternalMedia src={src}>{file}</ExternalMedia>}{block.transcript && <details className="video-transcript"><summary>{labels.transcript}</summary><p><LatexText>{block.transcript}</LatexText></p></details>}</>;
}
