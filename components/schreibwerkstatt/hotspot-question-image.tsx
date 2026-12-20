"use client";

import { useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";
import { isBuiltinExampleAssetUrl } from "@/lib/schreibwerkstatt/domain/lesson-input";
import type { HotspotArea } from "@/lib/schreibwerkstatt/domain/question-formats";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { MediaImage } from "./media-image";
import { ExternalMedia } from "./external-media";
import { LatexText } from "./latex-text";
import { Icon } from "./icon";

type Labels = Dictionary["workshop"]["quiz"]["formats"];
type Point = { x: number; y: number };
type DragState =
  | { pointerId: number; mode: "draw"; startClientX: number; startClientY: number; startX: number; startY: number; moved: boolean }
  | { pointerId: number; mode: "move"; areaId: string; startClientX: number; startClientY: number; origin: HotspotArea; snapshot: HotspotArea[] }
  | { pointerId: number; mode: "resize"; areaId: string; origin: HotspotArea; snapshot: HotspotArea[] };

const round1 = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function clampArea(area: HotspotArea): HotspotArea {
  const width = round1(clamp(area.width, 4, 100));
  const height = round1(clamp(area.height, 4, 100));
  const x = round1(clamp(area.x, width / 2, 100 - width / 2));
  const y = round1(clamp(area.y, height / 2, 100 - height / 2));
  return { ...area, x, y, width, height };
}

function areaStyle(area: HotspotArea) {
  return {
    left: `${area.x - area.width / 2}%`,
    top: `${area.y - area.height / 2}%`,
    width: `${area.width}%`,
    height: `${area.height}%`,
  };
}

export function HotspotQuestionImage({
  media, areas = [], prompts = [], clicks = {}, disabled = false,
  labels: t, partStates, revealedAreas, onAreasChange, onClicksChange,
}: {
  media?: QuestionMedia;
  areas?: HotspotArea[];
  prompts?: { id: string; prompt: string }[];
  clicks?: Record<string, Point>;
  disabled?: boolean;
  labels: Labels;
  partStates?: Record<string, "correct" | "incorrect">;
  revealedAreas?: HotspotArea[];
  onAreasChange?: (areas: HotspotArea[]) => void;
  onClicksChange?: (clicks: Record<string, Point>) => void;
}) {
  const editable = Boolean(onAreasChange);
  const [loadedSource, setLoadedSource] = useState("");
  const [aspectRatio, setAspectRatio] = useState(1.4);
  const [tool, setTool] = useState<"rect" | "circle">("rect");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [previewArea, setPreviewArea] = useState<HotspotArea | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  if (media?.type !== "image") return null;
  let source = media.mediaId ? `/api/schreibwerkstatt/media/${media.mediaId}` : isBuiltinExampleAssetUrl(media.url) ? media.url : "";
  if (!source) {
    try {
      const url = new URL(media.url);
      if (url.protocol === "https:" && !url.username && !url.password) source = url.href;
    } catch {}
  }
  if (!source) return null;

  const activeId = areas.find(area => area.id === selectedId)?.id ?? areas[0]?.id ?? null;
  const activePromptId = (!disabled && selectedPromptId && prompts.some(item => item.id === selectedPromptId) ? selectedPromptId : null)
    ?? prompts.find(item => !clicks[item.id])?.id
    ?? prompts[0]?.id
    ?? null;

  function toPercent(clientX: number, clientY: number) {
    const bounds = root.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    return {
      x: round1(clamp((clientX - bounds.left) / bounds.width * 100, 0, 100)),
      y: round1(clamp((clientY - bounds.top) / bounds.height * 100, 0, 100)),
      bounds,
    };
  }

  function buildDrawnArea(startX: number, startY: number, curX: number, curY: number, dxPx: number, dyPx: number, bounds: DOMRect): HotspotArea {
    if (tool === "rect") {
      const left = Math.min(startX, curX), right = Math.max(startX, curX);
      const top = Math.min(startY, curY), bottom = Math.max(startY, curY);
      return clampArea({
        id: "preview",
        shape: "rect",
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        width: Math.max(4, right - left),
        height: Math.max(4, bottom - top),
        prompt: "",
      });
    }
    const radiusPx = Math.max(12, Math.hypot(dxPx, dyPx));
    const width = Math.min(100, 2 * radiusPx / bounds.width * 100);
    const height = Math.min(100, 2 * radiusPx / bounds.height * 100);
    return clampArea({ id: "preview", shape: "circle", x: startX, y: startY, width, height, prompt: "" });
  }

  function updateDrag(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    const coords = toPercent(event.clientX, event.clientY);
    if (!current || current.pointerId !== event.pointerId || !coords || disabled) return;

    if (current.mode === "draw") {
      const dxPx = event.clientX - current.startClientX;
      const dyPx = event.clientY - current.startClientY;
      if (!current.moved && Math.hypot(dxPx, dyPx) < 5) return;
      current.moved = true;
      if (areas.length < 9) {
        setPreviewArea(buildDrawnArea(current.startX, current.startY, coords.x, coords.y, dxPx, dyPx, coords.bounds));
      }
      return;
    }

    if (!onAreasChange) return;
    if (current.mode === "move") {
      const dx = (event.clientX - current.startClientX) / coords.bounds.width * 100;
      const dy = (event.clientY - current.startClientY) / coords.bounds.height * 100;
      const updated = clampArea({ ...current.origin, x: current.origin.x + dx, y: current.origin.y + dy });
      onAreasChange(current.snapshot.map(item => item.id === current.areaId ? updated : item));
      return;
    }

    const halfW = clamp(Math.abs(coords.x - current.origin.x), 2, Math.min(current.origin.x, 100 - current.origin.x));
    const halfH = current.origin.shape === "circle"
      ? clamp(halfW * aspectRatio, 2, Math.min(current.origin.y, 100 - current.origin.y))
      : clamp(Math.abs(coords.y - current.origin.y), 2, Math.min(current.origin.y, 100 - current.origin.y));
    const width = current.origin.shape === "circle" ? halfH / aspectRatio * 2 : halfW * 2;
    const updated = clampArea({ ...current.origin, width: Math.max(4, width), height: Math.max(4, halfH * 2) });
    onAreasChange(current.snapshot.map(item => item.id === current.areaId ? updated : item));
  }

  function endDrag(event: PointerEvent<HTMLElement>, cancel = false) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);

    if (cancel) {
      setPreviewArea(null);
      if (current.mode !== "draw") onAreasChange?.(current.snapshot);
      return;
    }

    if (current.mode === "draw") {
      const coords = toPercent(event.clientX, event.clientY);
      if (current.moved) {
        if (coords && areas.length < 9 && onAreasChange) {
          const dxPx = event.clientX - current.startClientX;
          const dyPx = event.clientY - current.startClientY;
          const created = { ...buildDrawnArea(current.startX, current.startY, coords.x, coords.y, dxPx, dyPx, coords.bounds), id: randomId() };
          setSelectedId(created.id);
          onAreasChange([...areas, created]);
        }
      } else if (onAreasChange) {
        if (areas.length < 9) {
          const defaultHeight = tool === "circle" ? clamp(round1(16 * aspectRatio), 6, 60) : 16;
          const created = clampArea({ id: randomId(), shape: tool, x: current.startX, y: current.startY, width: 16, height: defaultHeight, prompt: "" });
          setSelectedId(created.id);
          onAreasChange([...areas, created]);
        } else if (activeId) {
          onAreasChange(areas.map(item => item.id === activeId ? clampArea({ ...item, x: current.startX, y: current.startY }) : item));
        }
      }
      setPreviewArea(null);
    }
  }

  function handleLearnerClick(event: MouseEvent<HTMLButtonElement>) {
    if (!onClicksChange || disabled || loadedSource !== source || event.detail === 0 || !activePromptId) return;
    const coords = toPercent(event.clientX, event.clientY);
    if (!coords) return;
    const nextClicks = { ...clicks, [activePromptId]: { x: coords.x, y: coords.y } };
    onClicksChange(nextClicks);
    setSelectedPromptId(prompts.find(item => !nextClicks[item.id])?.id ?? activePromptId);
  }

  const image = <MediaImage
    src={source}
    alt={media.alt}
    width={1000}
    height={700}
    sizes={editable ? "(max-width: 36rem) 90vw, 560px" : "(max-width: 48rem) 90vw, 800px"}
    draggable={false}
    referrerPolicy="no-referrer"
    onLoad={event => {
      const element = event.currentTarget;
      if (element.naturalHeight) setAspectRatio(element.naturalWidth / element.naturalHeight);
      setLoadedSource(source);
    }}
    onError={() => setLoadedSource("")}
  />;

  const displayedAreas = editable ? (previewArea ? [...areas, previewArea] : areas) : (revealedAreas ?? []);

  const surface = <div className={`marked-question-image hotspot-question-image${editable ? " is-editable" : ""}`} ref={root}>
    {editable ? <div
      className="hotspot-surface"
      role="application"
      data-ready={loadedSource === source ? "true" : undefined}
      aria-label={t.hotspotCanvasLabel}
      onPointerDown={event => {
        if (disabled || loadedSource !== source || !event.isPrimary || event.button !== 0) return;
        if ((event.target as HTMLElement).closest(".hotspot-shape")) return;
        const coords = toPercent(event.clientX, event.clientY);
        if (!coords) return;
        event.preventDefault();
        drag.current = { pointerId: event.pointerId, mode: "draw", startClientX: event.clientX, startClientY: event.clientY, startX: coords.x, startY: coords.y, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={updateDrag}
      onPointerUp={event => endDrag(event)}
      onPointerCancel={event => endDrag(event, true)}
    >{image}</div> : <button
      type="button"
      className="image-marker-surface hotspot-surface is-learner"
      data-ready={loadedSource === source ? "true" : undefined}
      aria-label={t.hotspotClickLabel}
      disabled={disabled}
      onClick={handleLearnerClick}
    >{image}</button>}

    {loadedSource === source && <div className="image-marker-overlay" aria-hidden={!editable}>
      {displayedAreas.map((area, index) => {
        const isPreview = area.id === "preview";
        if (!editable) {
          return <span key={area.id} className={`hotspot-shape is-revealed${area.shape === "circle" ? " is-circle" : ""}`} style={areaStyle(area)}>
            <span className="hotspot-shape-index" aria-hidden="true">{index + 1}</span>
          </span>;
        }
        return <div
          key={area.id}
          role={isPreview ? undefined : "button"}
          tabIndex={isPreview ? undefined : 0}
          data-hotspot-id={area.id}
          className={`hotspot-shape${area.shape === "circle" ? " is-circle" : ""}${activeId === area.id ? " is-selected" : ""}${isPreview ? " is-preview" : ""}`}
          style={areaStyle(area)}
          aria-label={isPreview ? undefined : t.hotspotAreaLabel.replace("{number}", String(index + 1))}
          onPointerDown={event => {
            if (isPreview || disabled || !event.isPrimary || event.button !== 0 || !onAreasChange) return;
            if ((event.target as HTMLElement).closest(".hotspot-resize-handle")) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.focus({ preventScroll: true });
            setSelectedId(area.id);
            drag.current = { pointerId: event.pointerId, mode: "move", areaId: area.id, startClientX: event.clientX, startClientY: event.clientY, origin: area, snapshot: areas };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={updateDrag}
          onPointerUp={event => endDrag(event)}
          onPointerCancel={event => endDrag(event, true)}
          onKeyDown={event => {
            if (isPreview || disabled || !onAreasChange) return;
            if (event.key === "Escape" && drag.current) {
              event.preventDefault();
              endDrag(event as unknown as PointerEvent<HTMLElement>, true);
              return;
            }
            const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
            const direction = directions[event.key];
            if (direction) {
              event.preventDefault();
              event.stopPropagation();
              const step = event.shiftKey ? 5 : 1;
              onAreasChange(areas.map(item => item.id === area.id ? clampArea({ ...item, x: item.x + direction[0] * step, y: item.y + direction[1] * step }) : item));
              return;
            }
            if (event.key === "+" || event.key === "=" || event.key === "-") {
              event.preventDefault();
              event.stopPropagation();
              const delta = event.key === "-" ? -2 : 2;
              onAreasChange(areas.map(item => item.id === area.id ? clampArea({ ...item, width: item.width + delta, height: item.shape === "circle" ? (item.width + delta) * aspectRatio : item.height + delta }) : item));
            }
          }}
        >
          {!isPreview && <span className="hotspot-shape-index" aria-hidden="true">{index + 1}</span>}
          {!isPreview && <button
            type="button"
            className="hotspot-resize-handle"
            aria-label={t.hotspotResize.replace("{number}", String(index + 1))}
            onPointerDown={event => {
              if (disabled || !event.isPrimary || event.button !== 0 || !onAreasChange) return;
              event.preventDefault();
              event.stopPropagation();
              setSelectedId(area.id);
              drag.current = { pointerId: event.pointerId, mode: "resize", areaId: area.id, origin: area, snapshot: areas };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={updateDrag}
            onPointerUp={event => endDrag(event)}
            onPointerCancel={event => endDrag(event, true)}
          />}
        </div>;
      })}

      {!editable && prompts.map((item, index) => {
        const point = clicks[item.id];
        if (!point) return null;
        const state = partStates?.[item.id];
        return <button
          key={item.id}
          type="button"
          className={`hotspot-click-pin${state ? ` is-${state}` : ""}`}
          style={{ left: `${point.x}%`, top: `${point.y}%` }}
          disabled={disabled}
          aria-label={t.hotspotRemovePin.replace("{number}", String(index + 1))}
          onClick={event => {
            event.stopPropagation();
            if (disabled || !onClicksChange) return;
            const next = { ...clicks };
            delete next[item.id];
            setSelectedPromptId(item.id);
            onClicksChange(next);
          }}
        >{index + 1}</button>;
      })}
    </div>}
  </div>;

  const body = media.mediaId || isBuiltinExampleAssetUrl(source) ? surface : <ExternalMedia src={source}>{surface}</ExternalMedia>;

  if (!editable) {
    return <div className="hotspot-answer">
      <p className="muted">{t.hotspotHint}</p>
      <ol className="hotspot-prompt-list">
        {prompts.map((item, index) => {
          const state = partStates?.[item.id];
          const isCurrent = !disabled && activePromptId === item.id;
          const placed = Boolean(clicks[item.id]);
          const text = item.prompt.trim() || t.hotspotAreaLabel.replace("{number}", String(index + 1));
          return <li key={item.id}>
            <button
              type="button"
              className={`hotspot-prompt-item${isCurrent ? " is-active" : ""}${state ? ` is-${state}` : ""}`}
              aria-pressed={!disabled ? isCurrent : undefined}
              disabled={disabled}
              onClick={() => setSelectedPromptId(item.id)}
            >
              <span className="marker-editor-badge" aria-hidden="true">{index + 1}</span>
              <span className="hotspot-prompt-text"><LatexText>{text}</LatexText></span>
              {state
                ? <span className="quiz-part-mark" aria-hidden="true">{state === "correct" ? "✓" : "✕"}</span>
                : placed && <span className="hotspot-prompt-arrow" aria-hidden="true">→ {index + 1}</span>}
            </button>
          </li>;
        })}
      </ol>
      {body}
    </div>;
  }

  return <div className="hotspot-editor">
    <div className="hotspot-toolbar" role="toolbar" aria-label={t.hotspotShapeLabel}>
      <button type="button" className="button button-secondary" aria-pressed={tool === "rect"} onClick={() => setTool("rect")}>{t.hotspotRect}</button>
      <button type="button" className="button button-secondary" aria-pressed={tool === "circle"} onClick={() => setTool("circle")}>{t.hotspotCircle}</button>
    </div>
    {body}
    {areas.map((area, index) => <div className={`marker-editor-row hotspot-editor-row${activeId === area.id ? " is-active" : ""}`} key={area.id}>
      <span className="marker-editor-badge" aria-hidden="true">{index + 1}</span>
      <input
        value={area.prompt}
        aria-label={t.hotspotQuestionLabel.replace("{number}", String(index + 1))}
        placeholder={t.hotspotQuestionPlaceholder.replace("{number}", String(index + 1))}
        maxLength={1000}
        onFocus={() => setSelectedId(area.id)}
        onChange={event => onAreasChange?.(areas.map(item => item.id === area.id ? { ...item, prompt: event.target.value } : item))}
      />
      <select className="hotspot-shape-select" aria-label={t.hotspotAreaShape.replace("{number}", String(index + 1))} value={area.shape} onFocus={() => setSelectedId(area.id)} onChange={event => {
        const shape = event.target.value as "rect" | "circle";
        onAreasChange?.(areas.map(item => item.id === area.id ? clampArea({ ...item, shape, height: shape === "circle" ? item.width * aspectRatio : item.height }) : item));
      }}>
        <option value="rect">{t.hotspotRect}</option>
        <option value="circle">{t.hotspotCircle}</option>
      </select>
      <button type="button" className="quiz-remove-item" aria-label={t.hotspotRemoveArea.replace("{number}", String(index + 1))} title={t.hotspotRemoveArea.replace("{number}", String(index + 1))} onClick={() => onAreasChange?.(areas.filter(item => item.id !== area.id))}><Icon name="close" /></button>
    </div>)}
  </div>;
}
