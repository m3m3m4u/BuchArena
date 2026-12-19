"use client";

import { useId, useRef, useState } from "react";
import { MAX_FORMULA_LENGTH, formulaSource } from "@/lib/schreibwerkstatt/domain/latex";
import { renderFormula } from "@/lib/schreibwerkstatt/latex";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MathFormula } from "./latex-text";

export function FormulaTool({ disabled, onInsert }: { disabled: boolean; onInsert: (source: string) => void }) {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const ui = dict.workshop.overview.editorUi;
  const a11y = dict.platformUi.editorA11y;
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const titleId = useId(); const fieldId = useId();
  const [latex, setLatex] = useState("\\frac{a}{b}");
  const [display, setDisplay] = useState(false);
  const result = renderFormula(latex, display, {
    empty: a11y.formulaEmptyError,
    tooLong: a11y.formulaTooLongError.replace("{max}", String(MAX_FORMULA_LENGTH)),
    invalid: a11y.formulaInvalidError,
  });
  function insert() {
    if (result.error !== null || disabled) return;
    dialog.current?.close(); onInsert(formulaSource(latex, display));
  }
  return <>
    <button type="button" disabled={disabled} aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); input.current?.focus(); }}>{ui.formulaInsert}</button>
    <dialog className="formula-dialog" ref={dialog} aria-labelledby={titleId}>
      <div className="editor-overlay-header"><h2 id={titleId}>{ui.formulaDialogTitle}</h2><button type="button" className="text-button" onClick={() => dialog.current?.close()}>{ui.confirmDefaultCancel}</button></div>
      <div className="editor-overlay-body">
        <label className="field-label" htmlFor={fieldId}>{ui.formulaLabel}</label>
        <textarea id={fieldId} ref={input} value={latex} maxLength={MAX_FORMULA_LENGTH} rows={4} spellCheck={false} onChange={event => setLatex(event.target.value)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); insert(); } }} />
        <label className="checkbox-label"><input type="checkbox" checked={display} onChange={event => setDisplay(event.target.checked)} />{ui.formulaDisplay}</label>
        <p className="muted">{ui.formulaHint}</p>
        <div className="formula-examples" aria-label={ui.formulaExamples}>{["x^2 + y^2 = z^2", "\\frac{a}{b}", "\\sqrt{x}", "\\sum_{i=1}^{n} i"].map(example => <button type="button" className="text-button" key={example} onClick={() => setLatex(example)}><code>{example}</code></button>)}</div>
        <div className="formula-preview" aria-label={ui.formulaPreview}><p className="small-label">{ui.formulaPreviewLabel}</p>{result.error !== null ? <p className="form-error" role="status">{result.error}</p> : <MathFormula latex={latex} display={display} />}</div>
        <button type="button" className="button button-primary" disabled={result.error !== null || disabled} onClick={insert}>{ui.formulaApply}</button>
      </div>
    </dialog>
  </>;
}
