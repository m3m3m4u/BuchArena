"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

type Options = { title?: string; confirmLabel?: string };
type Confirm = (message: string, options?: Options, signal?: AbortSignal) => Promise<boolean>;
type Question = { message: string; options: Options; opener: HTMLElement | null; resolve: (value: boolean) => void; cleanup: () => void };
const ConfirmationContext = createContext<Confirm | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const [question, setQuestion] = useState<Question | null>(null);
  const current = useRef<Question | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId(), messageId = useId();
  const finish = useCallback((accepted: boolean) => {
    const active = current.current;
    if (!active) return;
    current.current = null; active.cleanup(); dialog.current?.close(); setQuestion(null); active.resolve(accepted);
    requestAnimationFrame(() => { if (!current.current && active.opener?.isConnected) active.opener.focus({ preventScroll: true }); });
  }, []);
  const confirm = useCallback<Confirm>((message, options = {}, signal) => new Promise(resolve => {
    // Ignore double clicks and requests from components which have already been closed.
    if (current.current || signal?.aborted) { resolve(false); return; }
    const aborted = () => finish(false);
    const next = { message, options, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null, resolve, cleanup: () => signal?.removeEventListener("abort", aborted) };
    current.current = next; signal?.addEventListener("abort", aborted, { once: true }); setQuestion(next);
  }), [finish]);
  useEffect(() => { if (question) { dialog.current?.showModal(); cancel.current?.focus(); } }, [question]);
  useEffect(() => () => { const active = current.current; current.current = null; active?.cleanup(); active?.resolve(false); }, []);
  return <ConfirmationContext value={confirm}>{children}<dialog ref={dialog} className="confirmation-overlay" aria-labelledby={titleId} aria-describedby={messageId} onCancel={event => { event.preventDefault(); finish(false); }} onClose={() => { if (!dialog.current?.open) finish(false); }}>
    <div className="editor-overlay-header"><h2 id={titleId}>{question?.options.title ?? ui.confirmDefaultTitle}</h2></div>
    <div className="editor-overlay-body"><p id={messageId}>{question?.message}</p><div className="account-actions"><button ref={cancel} type="button" className="button button-secondary" onClick={() => finish(false)}>{ui.confirmDefaultCancel}</button><button type="button" className="button button-primary" onClick={() => finish(true)}>{question?.options.confirmLabel ?? ui.confirmDefaultOk}</button></div></div>
  </dialog></ConfirmationContext>;
}

export function useConfirm() {
  const confirm = useContext(ConfirmationContext);
  if (!confirm) throw new Error("CONFIRMATION_PROVIDER_REQUIRED");
  const lifetime = useRef<AbortController | null>(null);
  useEffect(() => { const controller = new AbortController(); lifetime.current = controller; return () => controller.abort(); }, []);
  return useCallback((message: string, options?: Options) => lifetime.current && !lifetime.current.signal.aborted ? confirm(message, options, lifetime.current.signal) : Promise.resolve(false), [confirm]);
}
