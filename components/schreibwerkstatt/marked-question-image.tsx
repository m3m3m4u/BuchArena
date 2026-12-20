"use client";

import { useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";
import { isBuiltinExampleAssetUrl } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MediaImage } from "./media-image";
import { ExternalMedia } from "./external-media";

const clampPosition = (value: number) => Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;

export function MarkedQuestionImage({ media, markers, onPlace, selectedId, onMarkerClick, onMarkerMove, markerName, disabled, onAspectRatioChange }: {
  media?: QuestionMedia; markers: { id: string; x: number; y: number }[];
  onPlace?: (x: number, y: number) => void; selectedId?: string;
  onMarkerClick?: (id: string) => void; markerName?: (id: string, index: number) => string; disabled?: boolean;
  onMarkerMove?: (id: string, x: number, y: number) => void;
  onAspectRatioChange?: (ratio: number) => void;
}) {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const a11y = dict.platformUi.editorA11y;
  const markerFormat = dict.workshop.quiz.formats.marker;
  const [loadedSource, setLoadedSource] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerId: number; markerId: string; startX: number; startY: number; x: number; y: number; moved: boolean } | null>(null);
  if (media?.type !== "image") return null;
  let source = media.mediaId ? `/api/schreibwerkstatt/media/${media.mediaId}` : isBuiltinExampleAssetUrl(media.url) ? media.url : "";
  if (!source) { try { const url = new URL(media.url); if (url.protocol === "https:" && !url.username && !url.password) source = url.href; } catch {} }
  if (!source) return null;
  const place = (event: MouseEvent<HTMLButtonElement>) => {
    // Keyboard activation leaves the point in place; arrow keys move the focused marker.
    if (!onPlace || disabled || loadedSource !== source || event.detail === 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onPlace(clampPosition((event.clientX - bounds.left) / bounds.width * 100), clampPosition((event.clientY - bounds.top) / bounds.height * 100));
  };
  function moveMarker(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    const bounds = root.current?.getBoundingClientRect();
    if (!current || current.pointerId !== event.pointerId || !onMarkerMove || disabled || !bounds?.width || !bounds.height) return;
    const dx = event.clientX - current.startX, dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 3) return;
    current.moved = true;
    onMarkerMove(current.markerId, clampPosition(current.x + dx / bounds.width * 100), clampPosition(current.y + dy / bounds.height * 100));
  }
  function finishDrag(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (cancel) onMarkerMove?.(current.markerId, current.x, current.y);
    else moveMarker(event);
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  const image = <MediaImage src={source} alt={media.alt} width={1000} height={700} sizes={onMarkerMove ? "(max-width: 36rem) 90vw, 560px" : "(max-width: 48rem) 90vw, 800px"} draggable={false} referrerPolicy="no-referrer" onLoad={event => {
    const image = event.currentTarget;
    if (image.naturalHeight) onAspectRatioChange?.(image.naturalWidth / image.naturalHeight);
    setLoadedSource(source);
  }} onError={() => setLoadedSource("")} />;
  const content = <div className={`marked-question-image${onMarkerMove ? " is-editable" : ""}`} ref={root}>
    {onPlace ? <button type="button" className="image-marker-surface" aria-label={a11y.placeMarkerAria} onClick={place}>{image}</button> : image}
    {loadedSource === source && <div className="image-marker-overlay" aria-hidden={!onMarkerClick && !onMarkerMove}>{markers.map((marker, index) => onMarkerClick || onMarkerMove ? <button type="button" data-marker-id={marker.id} className={`image-marker${selectedId === marker.id ? " is-selected" : ""}`} key={marker.id} style={{ left: `${marker.x}%`, top: `${marker.y}%` }} disabled={disabled} aria-label={markerName?.(marker.id, index) ?? markerFormat.replace("{number}", String(index + 1))} aria-pressed={onMarkerMove ? selectedId === marker.id : undefined} onClick={() => onMarkerClick?.(marker.id)} onPointerDown={event => {
      if (!onMarkerMove || disabled || !event.isPrimary || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      event.currentTarget.focus({ preventScroll: true });
      onMarkerClick?.(marker.id);
      drag.current = { pointerId: event.pointerId, markerId: marker.id, startX: event.clientX, startY: event.clientY, x: marker.x, y: marker.y, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={moveMarker} onPointerUp={event => finishDrag(event)} onPointerCancel={event => finishDrag(event, true)} onLostPointerCapture={() => { drag.current = null; }} onKeyDown={event => {
      if (!onMarkerMove || disabled) return;
      if (event.key === "Escape" && drag.current) {
        event.preventDefault(); event.stopPropagation();
        const current = drag.current; drag.current = null;
        onMarkerMove(current.markerId, current.x, current.y);
        if (event.currentTarget.hasPointerCapture(current.pointerId)) event.currentTarget.releasePointerCapture(current.pointerId);
        return;
      }
      const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const direction = directions[event.key];
      if (!direction) return;
      event.preventDefault(); event.stopPropagation();
      const step = event.shiftKey ? 10 : 1;
      onMarkerMove(marker.id, clampPosition(marker.x + direction[0] * step), clampPosition(marker.y + direction[1] * step));
    }}>{index + 1}</button> : <span className={`image-marker${selectedId === marker.id ? " is-selected" : ""}`} key={marker.id} style={{ left: `${marker.x}%`, top: `${marker.y}%` }}>{index + 1}</span>)}</div>}
  </div>;
  return media.mediaId || isBuiltinExampleAssetUrl(source) ? content : <ExternalMedia src={source}>{content}</ExternalMedia>;
}
