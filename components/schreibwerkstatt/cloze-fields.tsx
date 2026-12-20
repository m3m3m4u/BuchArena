"use client";

import { Fragment, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText } from "./latex-text";

type Target = number | "bank" | null;
type Labels = Dictionary["workshop"]["quiz"]["cloze"];

export function ClozeFields({ segments, words, initialAnswer, disabled, onChange, labels, inputMode = "bank", slotStates }: {
  segments: string[]; words: string[]; initialAnswer?: string[]; disabled: boolean; onChange: (answer: string[]) => void; labels: Labels;
  inputMode?: "bank" | "text"; slotStates?: Record<string, "correct" | "incorrect">;
}) {
  // DTOs shuffle the bank on each request; keep token identities stable during an attempt.
  const [bank] = useState(words);
  const [typed, setTyped] = useState<string[]>(() => segments.slice(1).map((_, index) => initialAnswer?.[index] ?? ""));
  const [slots, setSlots] = useState<(number | null)[]>(() => {
    const used = new Set<number>();
    return segments.slice(1).map((_, index) => {
      const token = bank.findIndex((word, id) => !used.has(id) && word === initialAnswer?.[index]);
      if (token < 0) return null;
      used.add(token);
      return token;
    });
  });
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const pointer = useRef<{ id: number; token: number; x: number; y: number; started: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [target, setTarget] = useState<Target>(null);
  const [floating, setFloating] = useState<{ x: number; y: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  function finish() {
    dragging.current = null;
    pointer.current = null;
    setActive(null); setTarget(null); setFloating(null);
  }
  function place(token: number, to: Target) {
    if (disabled || to === null) return;
    const next = [...slots];
    const from = next.indexOf(token);
    if (from >= 0) next[from] = to === "bank" ? null : next[to];
    if (to !== "bank") next[to] = token;
    setSlots(next);
    onChange(next.map((id) => id === null ? "" : bank[id]));
    setSelected(null);
    setAnnouncement(to === "bank" ? labels.returned.replace("{word}", bank[token]) : labels.placed.replace("{word}", bank[token]).replace("{number}", String(to + 1)));
  }
  function activate(token: number | null, slot?: number) {
    if (disabled) return;
    if (slot !== undefined) {
      if (selected !== null) place(selected, slot);
      else if (token !== null) place(token, "bank");
    } else setSelected(selected === token ? null : token);
  }
  function targetAt(x: number, y: number): Target {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-cloze-slot], [data-cloze-bank]");
    if (!element || !root.current?.contains(element)) return null;
    return element.hasAttribute("data-cloze-bank") ? "bank" : Number(element.dataset.clozeSlot);
  }
  function pointerDown(event: PointerEvent<HTMLButtonElement>, token: number | null) {
    suppressClick.current = false;
    if (disabled || token === null || event.pointerType === "mouse" || !event.isPrimary) return;
    event.preventDefault();
    pointer.current = { id: event.pointerId, token, x: event.clientX, y: event.clientY, started: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId || disabled) return;
    if (!current.started && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return;
    current.started = true;
    dragging.current = current.token;
    setActive(current.token); setSelected(null);
    setFloating({ x: event.clientX, y: event.clientY });
    setTarget(targetAt(event.clientX, event.clientY));
  }
  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const current = pointer.current;
    if (!current || current.id !== event.pointerId) return;
    event.preventDefault();
    suppressClick.current = true;
    if (current.started) {
      place(current.token, targetAt(event.clientX, event.clientY));
    } else {
      const slot = event.currentTarget.closest<HTMLElement>("[data-cloze-slot]");
      activate(current.token, slot ? Number(slot.dataset.clozeSlot) : undefined);
    }
    finish();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function tokenButton(token: number | null, slot?: number) {
    const text = token === null ? labels.empty.replace("{number}", String((slot ?? 0) + 1)) : bank[token];
    const slotState = slot !== undefined ? slotStates?.[String(slot)] : undefined;
    return <button type="button" className={`cloze-token ${slot !== undefined ? "cloze-slot" : ""} ${token === null ? "cloze-empty" : ""}${slotState ? ` is-${slotState}` : ""}`}
      disabled={disabled} draggable={!disabled && token !== null} aria-pressed={token !== null && selected === token}
      aria-label={slot === undefined ? text : `${labels.gap.replace("{number}", String(slot + 1))}: ${text}`}
      data-dragging={active !== null && active === token || undefined} data-target={slot !== undefined && target === slot || undefined}
      onClick={(event) => {
        if (suppressClick.current && event.detail > 0) { suppressClick.current = false; return; }
        suppressClick.current = false;
        activate(token, slot);
      }}
      onDragStart={(event) => {
        if (disabled || token === null) { event.preventDefault(); return; }
        dragging.current = token; setActive(token); setSelected(null);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(token));
      }} onDragEnd={finish}
      onPointerDown={(event) => pointerDown(event, token)} onPointerMove={pointerMove} onPointerUp={pointerUp}
      onPointerCancel={(event) => { if (pointer.current?.id === event.pointerId) finish(); }} onLostPointerCapture={() => { if (pointer.current) finish(); }}>
      {slot !== undefined && <span className="cloze-slot-size" aria-hidden="true">{bank.map((word, index) => <span key={index} data-word={word} />)}</span>}
      <span className={slot !== undefined ? "cloze-slot-value" : undefined}>{token !== null && <LatexText>{text}</LatexText>}</span>
    </button>;
  }
  if (inputMode === "text") {
    return <div className="cloze-fields" ref={root}>
      <p className="muted cloze-hint">{labels.typeHint}</p>
      <div className="cloze-text">{segments.map((segment, index) => <Fragment key={index}><LatexText>{segment}</LatexText>{index < segments.length - 1 && <input type="text" className={`cloze-input${slotStates?.[String(index)] ? ` is-${slotStates[String(index)]}` : ""}`} value={typed[index] ?? ""} maxLength={1000} disabled={disabled} aria-label={labels.gap.replace("{number}", String(index + 1))} placeholder={`(${index + 1})`} onChange={(event) => {
        const next = typed.map((entry, current) => current === index ? event.target.value : entry);
        setTyped(next);
        onChange(next);
      }} />}</Fragment>)}</div>
    </div>;
  }
  return <div className="cloze-fields" ref={root} data-dragging={active !== null || undefined}
    onKeyDown={(event) => { if (event.key === "Escape") { finish(); setSelected(null); } }}
    onDragOver={(event) => {
      if (disabled || dragging.current === null) return;
      event.preventDefault(); event.dataTransfer.dropEffect = "move";
      setTarget(targetAt(event.clientX, event.clientY));
    }} onDragLeave={(event) => { if (!root.current?.contains(event.relatedTarget as Node | null)) setTarget(null); }}
    onDrop={(event) => {
      if (dragging.current === null) return;
      event.preventDefault(); place(dragging.current, targetAt(event.clientX, event.clientY)); finish();
    }}>
    <p className="muted cloze-hint">{labels.hint}</p>
    <div className="cloze-text">{segments.map((segment, index) => <Fragment key={index}><LatexText>{segment}</LatexText>{index < slots.length && <span data-cloze-slot={index}>{tokenButton(slots[index], index)}</span>}</Fragment>)}</div>
    <div className="cloze-bank" data-cloze-bank="" data-target={target === "bank" || undefined} role="group" aria-label={labels.bank}>
      <p className="small-label">{labels.bank}</p>
      <div className="cloze-bank-tokens">{bank.map((_, token) => !slots.includes(token) && <Fragment key={token}>{tokenButton(token)}</Fragment>)}</div>
      {slots.every((token) => token !== null) && <p className="muted">{labels.allPlaced}</p>}
    </div>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
    {floating && active !== null && !disabled && createPortal(<div className="cloze-floating cloze-token" aria-hidden="true" style={{ left: floating.x, top: floating.y }}><LatexText>{bank[active]}</LatexText></div>, root.current?.closest(".sw-scope") ?? document.querySelector(".sw-scope") ?? document.body)}
  </div>;
}
