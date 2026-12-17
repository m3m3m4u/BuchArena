"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from "@heroicons/react/24/outline";

type ChatComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sending?: boolean;
  placeholder?: string;
  maxLength?: number;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  submitButtonType?: "button" | "submit";
};

export function ChatComposer({
  value,
  onChange,
  onSend,
  sending = false,
  placeholder = "Nachricht schreiben …",
  maxLength = 5000,
  textareaRef,
  submitButtonType = "button",
}: ChatComposerProps) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  const assignRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      localRef.current = el;
      if (textareaRef) {
        textareaRef.current = el;
      }
    },
    [textareaRef],
  );

  const syncHeight = useCallback(() => {
    const el = localRef.current;
    if (!el) return;

    const minHeight = expanded ? 200 : 44;
    const maxHeight = expanded
      ? Math.min(420, Math.max(240, Math.floor(window.innerHeight * 0.48)))
      : 240;

    el.style.height = "auto";
    const nextHeight = Math.max(minHeight, Math.min(el.scrollHeight, maxHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [expanded]);

  useLayoutEffect(() => {
    syncHeight();
  }, [value, syncHeight]);

  useEffect(() => {
    window.addEventListener("resize", syncHeight);
    return () => window.removeEventListener("resize", syncHeight);
  }, [syncHeight]);

  const canSend = !sending && value.trim().length > 0;

  function triggerSend() {
    if (!canSend) return;
    setExpanded(false);
    onSend();
  }

  const showCounter = Boolean(maxLength && value.length >= Math.floor(maxLength * 0.7));

  return (
    <div className="rounded-xl border border-arena-border bg-white focus-within:border-arena-blue focus-within:ring-2 focus-within:ring-arena-blue/15 transition-colors">
      <textarea
        ref={assignRef}
        className="w-full bg-transparent border-0 outline-none resize-none font-sans text-base sm:text-[0.9375rem] leading-relaxed text-arena-text placeholder:text-arena-muted px-3.5 pt-2.5 pb-1.5 block"
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            triggerSend();
          }
        }}
      />
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-0.5">
        <span className="hidden sm:inline font-sans text-[11px] text-arena-muted">
          Enter zum Senden · Shift + Enter für neue Zeile
        </span>
        <div className="flex items-center gap-1.5 ml-auto">
          {showCounter && (
            <span className="font-sans text-[11px] text-arena-muted tabular-nums mr-1">
              {value.length}/{maxLength}
            </span>
          )}
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg p-1.5 text-arena-muted hover:text-arena-blue hover:bg-gray-100 transition-colors cursor-pointer border-0 bg-transparent"
            onClick={() => {
              setExpanded((prev) => !prev);
              localRef.current?.focus();
            }}
            aria-label={expanded ? "Schreibfeld verkleinern" : "Schreibfeld vergrößern"}
            title={expanded ? "Schreibfeld verkleinern" : "Schreibfeld vergrößern"}
          >
            {expanded ? (
              <ArrowsPointingInIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ArrowsPointingOutIcon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type={submitButtonType}
            className="btn btn-primary btn-sm font-sans !py-1.5 !px-4 font-bold text-base"
            disabled={!canSend}
            aria-label="Nachricht senden"
            onClick={
              submitButtonType === "button"
                ? triggerSend
                : () => {
                    if (canSend) setExpanded(false);
                  }
            }
          >
            {sending ? "…" : "↑"}
          </button>
        </div>
      </div>
    </div>
  );
}
