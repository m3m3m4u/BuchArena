"use client";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText } from "./latex-text";
import { CardAudioControl, CardFitText, CardMediaImage } from "./quiz-card-content";

export type MoveItem = { id: string; text: string; media?: QuestionMedia };
const itemLabel = (
  item: MoveItem,
  index: number,
  fallbacks: { image: string; audio: string },
) =>
  item.text.trim()
    ? item.text
    : item.media?.alt?.trim() ||
      (item.media?.type === "audio" ? fallbacks.audio : fallbacks.image).replace("{number}", String(index + 1));

export function MoveFields({ items, left, disabled, onChange, rowStates, allowExternalMedia, itemLabels }: {
  items: MoveItem[]; left?: MoveItem[]; disabled: boolean; onChange: (items: MoveItem[]) => void; rowStates?: Record<string, "correct" | "incorrect">;
  allowExternalMedia?: (media?: QuestionMedia) => boolean;
  itemLabels?: { playAudio: string; pauseAudio: string; externalImage: string; externalAudio: string; audioOnly: string };
}) {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const ui = dict.workshop.overview.editorUi;
  const a11y = dict.platformUi.editorA11y;
  const resolvedItemLabels = itemLabels ?? dict.workshop.quiz.itemMedia;
  const labelFallbacks = { image: a11y.imageItemFallback, audio: a11y.audioItemFallback };
  const isAllowed = allowExternalMedia ?? ((media?: QuestionMedia) => !media || Boolean(media.mediaId));
  const dragging = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const nativePreview = useRef<HTMLDivElement | null>(null);
  const pointer = useRef<{ id: number; handle: HTMLButtonElement; itemId: string; x: number; y: number; offsetX: number; offsetY: number; width: number; started: boolean } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [floating, setFloating] = useState<{ x: number; y: number; width: number } | null>(null);
  const [placed, setPlaced] = useState<{ id: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => () => { nativePreview.current?.remove(); }, []);
  useEffect(() => {
    if (!placed) return;
    const timer = setTimeout(() => setPlaced(null), 700);
    return () => clearTimeout(timer);
  }, [placed]);

  function finish() {
    dragging.current = null;
    const previous = pointer.current;
    pointer.current = null;
    if (previous?.handle.hasPointerCapture(previous.id)) previous.handle.releasePointerCapture(previous.id);
    nativePreview.current?.remove(); nativePreview.current = null;
    setActive(null); setTarget(null); setFloating(null);
  }
  function move(from: string, to: string) {
    if (disabled || from === to) return;
    const a = items.findIndex((item) => item.id === from), b = items.findIndex((item) => item.id === to);
    if (a < 0 || b < 0) return;
    const next = [...items];
    [next[a], next[b]] = [next[b], next[a]];
    setPlaced({ id: from });
    const movedLabel = itemLabel(items[a], a, labelFallbacks);
    const otherLabel = itemLabel(items[b], b, labelFallbacks);
    setAnnouncement(
      left
        ? a11y.moveAssignedAnnouncement
            .replace("{item}", movedLabel)
            .replace("{target}", itemLabel(left[b], b, labelFallbacks))
        : a11y.moveSwappedAnnouncement
            .replaceAll("{item}", movedLabel)
            .replace("{other}", otherLabel)
            .replace("{position}", String(b + 1))
            .replace("{total}", String(items.length)),
    );
    onChange(next);
  }

  function targetAt(x: number, y: number) {
    if (root.current) {
      const bounds = root.current.getBoundingClientRect();
      if (x < bounds.left || x > bounds.right) return null;
      const row = Array.from(root.current.querySelectorAll<HTMLElement>("[data-move-row]")).find(row => {
        const bounds = row.getBoundingClientRect();
        return y >= bounds.top && y <= bounds.bottom;
      });
      return row?.dataset.moveRow ?? null;
    }
    return null;
  }
  function startNative(event: DragEvent<HTMLDivElement>, item: MoveItem, index: number) {
    if (disabled || pointer.current || (event.target as HTMLElement).closest(".quiz-move-controls, .quiz-item-audio")) { event.preventDefault(); return; }
    dragging.current = item.id; setActive(item.id); setTarget(null); setPlaced(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", item.id);
    const bounds = event.currentTarget.getBoundingClientRect();
    const preview = document.createElement("div");
    preview.className = "move-fields-drag-preview move-fields-native-preview";
    preview.setAttribute("aria-hidden", "true");
    preview.textContent = itemLabel(item, index, labelFallbacks);
    preview.style.width = `${bounds.width}px`;
    document.body.append(preview);
    nativePreview.current = preview;
    event.dataTransfer.setDragImage(preview, event.clientX - bounds.left, Math.min(event.clientY - bounds.top, preview.offsetHeight));
  }
  function pointerDown(event: PointerEvent<HTMLButtonElement>, itemId: string) {
    if (event.pointerType === "mouse" || disabled || !event.isPrimary) return;
    event.preventDefault();
    const bounds = event.currentTarget.closest<HTMLElement>("[data-move-id]")!.getBoundingClientRect();
    pointer.current = { id: event.pointerId, handle: event.currentTarget, itemId, x: event.clientX, y: event.clientY, offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top, width: bounds.width, started: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId || disabled) return;
    if (!current.started && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return;
    current.started = true;
    dragging.current = current.itemId; setActive(current.itemId); setPlaced(null);
    setFloating({ x: Math.max(8, Math.min(window.innerWidth - current.width - 8, event.clientX - current.offsetX)), y: event.clientY - current.offsetY, width: current.width });
    setTarget(targetAt(event.clientX, event.clientY));
  }
  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    const to = current.started ? targetAt(event.clientX, event.clientY) : null;
    if (to) move(current.itemId, to);
    finish();
  }
  const isDragging = Boolean(active) && !disabled;
  const activeIndex = items.findIndex((item) => item.id === active);
  const activeItem = activeIndex >= 0 ? items[activeIndex] : undefined;

  function renderMatchBody(entry: MoveItem, index: number, textClass?: string) {
    const allowed = isAllowed(entry.media);
    const hasText = Boolean(entry.text.trim());
    const fallbackAudioText = !hasText && entry.media?.type === "audio" ? (allowed ? entry.media.alt.trim() || resolvedItemLabels.audioOnly : resolvedItemLabels.externalAudio) : "";
    const textContent = hasText ? <CardFitText measureKey={entry.text}><LatexText>{entry.text}</LatexText></CardFitText> : fallbackAudioText ? <CardFitText>{fallbackAudioText}</CardFitText> : null;
    return <>
      <div className="quiz-move-body">
        {entry.media?.type === "image" && <CardMediaImage media={entry.media} allowed={allowed} altFallback={itemLabel(entry, index, labelFallbacks)} externalImageLabel={resolvedItemLabels.externalImage} />}
        {textClass ? <span className={textClass}>{textContent}</span> : textContent}
      </div>
      {entry.media?.type === "audio" && <CardAudioControl media={entry.media} allowed={allowed} playLabel={resolvedItemLabels.playAudio} pauseLabel={resolvedItemLabels.pauseAudio} />}
    </>;
  }

  return <div ref={root} className={`move-fields quiz-move-list ${left ? "quiz-match-answers" : "quiz-sort-answers"}`} data-dragging={isDragging || undefined} onKeyDown={(event) => { if (event.key === "Escape" && dragging.current) { event.preventDefault(); finish(); } }} onDragEnter={(event) => {
    if (!dragging.current || disabled) return;
    event.preventDefault();
    setTarget(targetAt(event.clientX, event.clientY));
  }} onDragOver={(event) => {
    if (!dragging.current || disabled) return;
    event.preventDefault(); event.dataTransfer.dropEffect = "move";
    setTarget(targetAt(event.clientX, event.clientY));
  }} onDragLeave={(event) => { if (!root.current?.contains(event.relatedTarget as Node | null)) setTarget(null); }} onDrop={(event) => {
    if (!dragging.current) return;
    event.preventDefault();
    const to = targetAt(event.clientX, event.clientY);
    if (to) move(dragging.current, to);
    finish();
  }}>
    <p className="quiz-move-hint">{isDragging && target && target !== active ? ui.moveDropHint : ui.moveDragHint}</p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    {items.map((item, index) => {
      const isTarget = isDragging && target === item.id && active !== item.id;
      const state = rowStates?.[left ? left[index]?.id ?? "" : String(index)];
      const label = itemLabel(item, index, labelFallbacks);
      const leftEntry = left?.[index];
      return <div className={`quiz-move-row move-fields-row ${isTarget && left ? "move-fields-match-target" : ""}`} data-move-row={item.id} key={leftEntry?.id ?? item.id}>
      {leftEntry ? <><div className={`quiz-move-fixed move-fields-fixed${leftEntry.media?.type === "audio" ? " has-audio" : ""}`}>{renderMatchBody(leftEntry, index)}</div><span className="move-fields-connector" aria-hidden="true">→</span></> : <span className="quiz-move-number move-fields-number">{index + 1}</span>}
      <div className={`quiz-move-card move-fields-card ${isDragging && active === item.id ? "move-fields-dragging" : ""} ${isTarget ? "move-fields-target" : ""} ${placed?.id === item.id ? "move-fields-placed" : ""}${state ? ` is-${state}` : ""}`} data-move-id={item.id} draggable={!disabled} aria-disabled={disabled || undefined} onDragStart={(event) => startNative(event, item, index)} onDragEnd={finish}>
        <button type="button" className="quiz-drag-handle move-fields-handle" disabled={disabled} aria-label={ui.moveHandleAria.replace("{label}", label)} onPointerDown={(event) => pointerDown(event, item.id)} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={(event) => { if (pointer.current?.id === event.pointerId) finish(); }} onLostPointerCapture={() => { if (pointer.current) finish(); }}><svg viewBox="0 0 16 24" aria-hidden="true" fill="currentColor">{[6, 12, 18].flatMap((y) => [5, 11].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" />))}</svg></button>
        {left ? renderMatchBody(item, index, "quiz-move-text") : <span className="quiz-move-text"><LatexText>{item.text}</LatexText></span>}
        {state && <span className="quiz-part-mark" aria-hidden="true">{state === "correct" ? "✓" : "✕"}</span>}
        <div className="quiz-move-controls move-fields-controls"><button type="button" disabled={disabled || isDragging || index === 0} aria-label={ui.moveUpAria.replace("{label}", label)} onClick={() => move(item.id, items[index - 1].id)}>↑</button><button type="button" disabled={disabled || isDragging || index === items.length - 1} aria-label={ui.moveDownAria.replace("{label}", label)} onClick={() => move(item.id, items[index + 1].id)}>↓</button></div>
      </div>
    </div>; })}
    {isDragging && floating && activeItem && createPortal(<div className="move-fields-drag-preview" aria-hidden="true" style={{ left: floating.x, top: floating.y, width: floating.width }}>{activeItem.text ? <LatexText>{activeItem.text}</LatexText> : itemLabel(activeItem, activeIndex, labelFallbacks)}</div>, root.current?.closest(".sw-scope") ?? document.querySelector(".sw-scope") ?? document.body)}
  </div>;
}
