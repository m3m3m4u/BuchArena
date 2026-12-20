"use client";

import { useMemo, useState } from "react";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import {
  GLOSSARY_MAX_ENTRIES,
  mergeGlossaryEntries,
  parseGlossaryText,
  type InvalidGlossaryLine,
} from "@/lib/schreibwerkstatt/domain/glossary-import";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { AutoTextarea } from "./auto-textarea";
import { Icon } from "./icon";
import { useConfirm } from "./confirmation-overlay";
import { EditorHelp } from "./editor-help";

function invalidReasonLabel(
  reason: InvalidGlossaryLine["reason"],
  labels: Dictionary["workshop"]["glossaryImport"],
): string {
  if (reason === "term_too_long") return labels.invalidTermTooLong;
  if (reason === "definition_too_long") return labels.invalidDefinitionTooLong;
  return labels.invalidMissingSeparator;
}

export function DraftGlossaryEditor({ draft, onChange, labels }: {
  draft: LocalDraft; onChange: (draft: LocalDraft) => boolean; labels: Dictionary["workshop"];
}) {
  const confirm = useConfirm();
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const imp = labels.glossaryImport;
  const [importOpen, setImportOpen] = useState(false);
  const [rawImport, setRawImport] = useState("");
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const parsed = useMemo(() => (rawImport.trim() ? parseGlossaryText(rawImport) : null), [rawImport]);
  const preview = useMemo(
    () =>
      parsed
        ? mergeGlossaryEntries(draft.glossary, parsed.entries, {
            overwriteExisting,
            maxEntries: GLOSSARY_MAX_ENTRIES,
            createId: () => "preview",
          })
        : null,
    [draft.glossary, parsed, overwriteExisting],
  );

  function applyImport() {
    if (!parsed || !preview) return;
    if (preview.overflow > 0 || preview.added + preview.updated === 0) return;
    const result = mergeGlossaryEntries(draft.glossary, parsed.entries, {
      overwriteExisting,
      maxEntries: GLOSSARY_MAX_ENTRIES,
      createId: randomId,
    });
    if (!onChange({ ...draft, glossary: result.next })) return;
    setStatusMessage(
      result.updated > 0
        ? imp.appliedStatus
            .replace("{added}", String(result.added))
            .replace("{updated}", String(result.updated))
        : imp.appliedStatusAddedOnly.replace("{added}", String(result.added)),
    );
    setRawImport("");
    setImportOpen(false);
  }

  return (
        <details className="draft-section workshop-editor-section">
          <summary><Icon name="chevron" /><h2>{labels.sections.glossary}</h2></summary>
          <div className="workshop-editor-section-body glossary-editor">
          <div className="editor-heading-actions">
            <EditorHelp title={ui.glossaryTitle}><p>{labels.glossaryDescription}</p></EditorHelp>
            <button
              type="button"
              className="button button-secondary"
              aria-expanded={importOpen}
              onClick={() => {
                setImportOpen((open) => !open);
                setStatusMessage("");
              }}
            >
              {imp.open}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={draft.glossary.length >= GLOSSARY_MAX_ENTRIES}
              onClick={() => onChange({ ...draft, glossary: [...draft.glossary, { id: randomId(), term: "", definition: "" }] })}
            >
              {labels.addTerm}
            </button>
          </div>
          {statusMessage && <p role="status" className="muted">{statusMessage}</p>}
          {importOpen && (
            <section className="glossary-import-panel" aria-label={imp.title}>
              <h3>{imp.title}</h3>
              <p className="muted">{imp.formatHint}</p>
              <div>
                <p className="small-label">{imp.exampleLabel}</p>
                <pre className="glossary-import-example">{imp.exampleText}</pre>
              </div>
              <label className="field-label">
                {imp.textareaLabel}
                <textarea
                  aria-label={imp.textareaLabel}
                  rows={6}
                  value={rawImport}
                  placeholder={imp.placeholder}
                  onChange={(event) => setRawImport(event.target.value)}
                />
              </label>
              <label className="checkbox-label quiz-compact-check">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  onChange={(event) => setOverwriteExisting(event.target.checked)}
                />
                <span>{imp.overwriteExisting}</span>
              </label>
              {parsed && preview && (
                <>
                  <div className="glossary-import-summary" role="status">
                    <span><strong>{imp.summaryAdded.replace("{count}", String(preview.added))}</strong></span>
                    {preview.updated > 0 && <span>{imp.summaryUpdated.replace("{count}", String(preview.updated))}</span>}
                    {preview.skippedExisting > 0 && <span>{imp.summarySkipped.replace("{count}", String(preview.skippedExisting))}</span>}
                    {parsed.duplicateCountInInput > 0 && (
                      <span>{imp.summaryDuplicatesInInput.replace("{count}", String(parsed.duplicateCountInInput))}</span>
                    )}
                  </div>
                  {preview.overflow > 0 && (
                    <p className="form-error" role="alert">
                      {imp.summaryOverflow
                        .replace("{max}", String(GLOSSARY_MAX_ENTRIES))
                        .replace("{overflow}", String(preview.overflow))}
                    </p>
                  )}
                  {parsed.invalidLines.length > 0 && (
                    <div>
                      <p className="form-error">
                        {imp.invalidTitle.replace("{count}", String(parsed.invalidLines.length))}
                      </p>
                      <ul className="glossary-import-invalid">
                        {parsed.invalidLines.slice(0, 5).map((line) => (
                          <li key={line.lineNumber}>
                            Zeile {line.lineNumber}: {invalidReasonLabel(line.reason, imp)} ({line.text.slice(0, 60)})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
              <div className="glossary-import-actions">
                <button
                  type="button"
                  className="button button-primary"
                  disabled={!preview || preview.overflow > 0 || preview.added + preview.updated === 0}
                  onClick={applyImport}
                >
                  {imp.apply}
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => {
                    setImportOpen(false);
                    setRawImport("");
                  }}
                >
                  {imp.cancel}
                </button>
              </div>
            </section>
          )}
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
