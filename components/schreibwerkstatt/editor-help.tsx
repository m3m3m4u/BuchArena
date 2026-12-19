"use client";

import { useId, type ReactNode } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function EditorHelp({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const locale = ("de" as const);
  const labels = getDictionary(locale).workshop.quiz;
  const helpLabel = labels.helpPrefix.replace("{title}", title);
  return <div className="editor-help">
    <button type="button" className="editor-help-button" popoverTarget={id} aria-controls={id} aria-haspopup="dialog" aria-label={helpLabel} title={helpLabel}><span aria-hidden="true">i</span></button>
    <div className="quiz-info-popover editor-help-popover" id={id} popover="auto" role="dialog" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{title}</h3>
      {children}
      <button type="button" className="button button-secondary" popoverTarget={id} popoverTargetAction="hide">{labels.closeHelp}</button>
    </div>
  </div>;
}
