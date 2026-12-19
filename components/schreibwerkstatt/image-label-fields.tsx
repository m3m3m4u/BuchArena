"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import type { LearningQuestion } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MarkedQuestionImage } from "./marked-question-image";
import { LatexText } from "./latex-text";

function connectionPath(word: DOMRect, board: DOMRect, x: number, y: number, inset = 0) {
  const sx = word.x + word.width / 2 - board.x, sy = word.y + word.height / 2 - board.y;
  const tx = x - board.x, ty = y - board.y;
  const dx = tx - sx, dy = ty - sy, length = Math.hypot(dx, dy) || 1;
  const factor = Math.min(1, word.width / 2 / (Math.abs(dx) || 1e-9), word.height / 2 / (Math.abs(dy) || 1e-9));
  return `M ${sx + dx * factor} ${sy + dy * factor} L ${tx - dx / length * inset} ${ty - dy / length * inset}`;
}

function arrangeLabels(labels: string[], markers: { id: string; x: number; y: number }[], answer: Record<string, string>, below: boolean) {
  const points = [...markers].sort((a, b) => below ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x);
  const connected = new Set(Object.values(answer));
  const remaining = labels.filter(label => !connected.has(label));
  // Use only the learner's connections and visible point positions to choose slots.
  return points.map(point => labels.includes(answer[point.id]) ? answer[point.id] : remaining.shift()!);
}

export function ImageLabelFields({ question, answer, onChange, disabled, labels, partStates }: {
  question: Extract<LearningQuestion, { type: "imageLabel" }>; answer: Record<string, string>;
  onChange: (answer: Record<string, string>) => void; disabled: boolean; labels: Dictionary["workshop"]["quiz"]["formats"];
  partStates?: Record<string, "correct" | "incorrect">;
}) {
  const root = useRef<HTMLDivElement>(null);
  const arrowId = useId().replace(/:/g, "");
  const [selected, setSelected] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [imageLayout, setImageLayout] = useState<"side" | "below">("side");
  const [labelOrder, setLabelOrder] = useState(question.labels);
  const [lines, setLines] = useState<{ id: string; path: string }[]>([]);
  const drag = useRef<{ pointerId: number; label: string; button: HTMLButtonElement; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [preview, setPreview] = useState<{ label: string; path: string; targetId?: string } | null>(null);
  const dragActive = Boolean(preview);
  const connectionKey = JSON.stringify(answer);
  useEffect(() => {
    const board = root.current;
    if (!board) return;
    let frame = 0;
    function measure() {
      if (!board) return;
      const bank = board.querySelector<HTMLElement>(".image-label-bank");
      if (bank && !drag.current && !selected) {
        const below = getComputedStyle(bank).gridRowStart === "2";
        const order = arrangeLabels(labelOrder, question.markers, JSON.parse(connectionKey), below);
        if (order.some((label, index) => label !== labelOrder[index])) { setLabelOrder(order); return; }
      }
      const bounds = board.getBoundingClientRect();
      const next: { id: string; path: string }[] = [];
      const values: Record<string, string> = JSON.parse(connectionKey);
      for (const [id, label] of Object.entries(values)) {
        const point = [...board.querySelectorAll<HTMLElement>("[data-marker-id]")].find(element => element.dataset.markerId === id);
        const word = [...board.querySelectorAll<HTMLElement>("[data-label]")].find(element => element.dataset.label === label);
        if (!point || !word) continue;
        const p = point.getBoundingClientRect(), w = word.getBoundingClientRect();
        next.push({ id, path: connectionPath(w, bounds, p.x + p.width / 2, p.y + p.height / 2, p.width / 2 + 1) });
      }
      setLines(next);
    }
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(schedule);
    resize.observe(board);
    const mutations = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element) || !record.target.closest(".image-link-arrows"))) schedule();
    });
    // Loading or consenting to an image creates its circles after the initial render.
    mutations.observe(board, { childList: true, subtree: true });
    schedule();
    return () => { resize.disconnect(); mutations.disconnect(); cancelAnimationFrame(frame); };
  }, [connectionKey, imageLayout, labelOrder, question.markers, selected, dragActive]);
  function disconnect(id: string) {
    if (disabled || !answer[id]) return;
    const next = { ...answer }; delete next[id]; onChange(next);
    setSelected(null);
    const number = String(question.markers.findIndex(marker => marker.id === id) + 1);
    setAnnouncement(labels.disconnected.replace("{number}", number));
  }
  function connect(id: string, label = selected) {
    if (disabled) return;
    const number = String(question.markers.findIndex(marker => marker.id === id) + 1);
    if (!label) {
      if (!answer[id]) return;
      disconnect(id); return;
    }
    const next = Object.fromEntries(Object.entries(answer).filter(([key, value]) => key !== id && value !== label));
    next[id] = label; onChange(next);
    setAnnouncement(labels.connected.replace("{word}", label).replace("{number}", number)); setSelected(null);
  }
  function markerAt(x: number, y: number) {
    return [...(root.current?.querySelectorAll<HTMLButtonElement>("[data-marker-id]") ?? [])].find(marker => {
      const bounds = marker.getBoundingClientRect();
      return !marker.disabled && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
    });
  }
  function finishDrag() {
    const current = drag.current;
    drag.current = null;
    setPreview(null);
    if (current?.button.hasPointerCapture(current.pointerId)) current.button.releasePointerCapture(current.pointerId);
  }
  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    const board = root.current?.getBoundingClientRect();
    if (!current || current.pointerId !== event.pointerId || disabled || !board) return;
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4) return;
    current.moved = true;
    suppressClick.current = true;
    setSelected(null);
    const target = markerAt(event.clientX, event.clientY);
    const point = target?.getBoundingClientRect();
    const x = point ? point.x + point.width / 2 : Math.max(board.left, Math.min(board.right, event.clientX));
    const y = point ? point.y + point.height / 2 : Math.max(board.top, Math.min(board.bottom, event.clientY));
    setPreview({ label: current.label, path: connectionPath(current.button.getBoundingClientRect(), board, x, y, point ? point.width / 2 + 1 : 0), targetId: target?.dataset.markerId });
  }
  const dragging = !disabled ? preview : null;
  const visibleLines = lines.filter(line => answer[line.id] !== dragging?.label);
  const bank = <div className="image-label-bank" role="group" aria-label={labels.labelBank}>{labelOrder.map(label => {
    const id = Object.keys(answer).find(id => answer[id] === label);
    const index = question.markers.findIndex(marker => marker.id === id);
    const state = id ? partStates?.[id] : undefined;
    return <div className="image-label-entry" key={label}><button type="button" data-label={label} draggable={false} className={`image-label-word${id ? " is-connected" : ""}${dragging?.label === label ? " is-dragging" : ""}${state ? ` is-${state}` : ""}`} aria-label={id ? `${label}, ${labels.marker.replace("{number}", String(index + 1))}` : label} aria-pressed={selected === label} disabled={disabled} onPointerDown={event => {
      if (disabled || !event.isPrimary || event.button !== 0 || drag.current) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      suppressClick.current = false;
      drag.current = { pointerId: event.pointerId, label, button: event.currentTarget, x: event.clientX, y: event.clientY, moved: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }} onPointerMove={moveDrag} onPointerUp={event => {
      const current = drag.current;
      if (!current || current.pointerId !== event.pointerId) return;
      if (current.moved && !disabled) {
        const targetId = markerAt(event.clientX, event.clientY)?.dataset.markerId;
        if (targetId) connect(targetId, current.label);
      }
      finishDrag();
    }} onPointerCancel={event => { if (drag.current?.pointerId === event.pointerId) finishDrag(); }} onLostPointerCapture={event => { if (drag.current?.pointerId === event.pointerId) finishDrag(); }} onClick={event => {
      if (suppressClick.current && event.detail !== 0) { suppressClick.current = false; return; }
      if (id && selected !== label) { const next = { ...answer }; delete next[id]; onChange(next); }
      setSelected(selected === label ? null : label);
    }}><LatexText>{label}</LatexText></button></div>;
  })}</div>;
  return <div className="image-label-fields"><p className="muted">{labels.imageHint}</p><div className={`image-link-board image-link-board-${imageLayout}`} ref={root} onKeyDown={event => {
    if (event.key === "Escape") { finishDrag(); setSelected(null); }
  }}>
    <svg className="image-link-arrows" aria-hidden="true"><defs><marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" /></marker></defs>{visibleLines.map(line => <path key={line.id} d={line.path} fill="none" stroke="currentColor" strokeWidth="3" markerEnd={`url(#${arrowId})`} />)}{dragging && <path className="image-link-preview" d={dragging.path} fill="none" stroke="currentColor" strokeWidth="3" markerEnd={`url(#${arrowId})`} />}{!disabled && !dragging && <g className="image-link-hit-targets">{visibleLines.map(line => <path key={line.id} data-connection-id={line.id} d={line.path} fill="none" stroke="transparent" strokeWidth="20" onClick={() => disconnect(line.id)} />)}</g>}</svg>
    {bank}<MarkedQuestionImage media={question.media} markers={question.markers} disabled={disabled} selectedId={dragging?.targetId} onAspectRatioChange={ratio => setImageLayout(ratio >= 1.35 ? "below" : "side")} onMarkerClick={connect} markerName={(id, index) => `${labels.marker.replace("{number}", String(index + 1))}${answer[id] ? `: ${answer[id]}` : ""}`} />
  </div><p role="status" className="sr-only">{announcement}</p></div>;
}
