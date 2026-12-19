"use client";

import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { AutoTextarea } from "./auto-textarea";
import { Icon } from "./icon";
import { useConfirm } from "./confirmation-overlay";
import { EditorHelp } from "./editor-help";

export function DraftGlossaryEditor({ draft, onChange, labels }: {
  draft: LocalDraft; onChange: (draft: LocalDraft) => boolean; labels: Dictionary["workshop"];
}) {
  const confirm = useConfirm();
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  return (
        <details className="draft-section workshop-editor-section">
          <summary><Icon name="chevron" /><h2>{labels.sections.glossary}</h2></summary>
          <div className="workshop-editor-section-body glossary-editor">
          <div className="editor-heading-actions">
            <EditorHelp title={ui.glossaryTitle}><p>{labels.glossaryDescription}</p></EditorHelp>
            <button type="button" className="button button-secondary" disabled={draft.glossary.length >= 200} onClick={() => onChange({ ...draft, glossary: [...draft.glossary, { id: randomId(), term: "", definition: "" }] })}>{labels.addTerm}</button>
          </div>
          {draft.glossary.length === 0 && <p className="draft-empty">{labels.emptyGlossary}</p>}
          {draft.glossary.map((term) => <div className="glossary-editor-term" key={term.id}>
            <label className="field-label">{labels.termLabel}<input maxLength={120} value={term.term} onChange={(event) => onChange({ ...draft, glossary: draft.glossary.map((item) => item.id === term.id ? { ...item, term: event.target.value } : item) })} /></label>
            <label className="field-label">{labels.definitionLabel}<AutoTextarea aria-label={labels.definitionLabel} maxLength={4000} value={term.definition} onChange={(event) => onChange({ ...draft, glossary: draft.glossary.map((item) => item.id === term.id ? { ...item, definition: event.target.value } : item) })} /></label>
            <button type="button" className="glossary-remove" aria-label={`${labels.removeTerm}: ${term.term}`} title={labels.removeTerm} onClick={async () => { if (await confirm(labels.confirmDelete, { title: ui.removeGlossaryTitle, confirmLabel: ui.removeConfirm })) onChange({ ...draft, glossary: draft.glossary.filter((item) => item.id !== term.id) }); }}><Icon name="close" /></button>
          </div>)}
          </div>
        </details>
  );
}
