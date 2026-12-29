"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { questionProblemSchema, type QuestionProblem } from "@/lib/schreibwerkstatt/domain/question-problem";
import { questionSummaryPrompt } from "@/lib/schreibwerkstatt/domain/quiz";
import type { FeedbackDto } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText } from "./latex-text";

export function SkipQuestion({ disabled, preview = false, onConfirm }: { disabled?: boolean; preview?: boolean; onConfirm: (problem: QuestionProblem) => void | Promise<void> }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.skipAndDeferred;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  return <>
    <button ref={triggerRef} type="button" className="text-button" disabled={disabled} onClick={() => {
      setPortalTarget(triggerRef.current?.closest(".sw-scope") ?? document.querySelector(".sw-scope") ?? document.body);
      setOpen(true);
    }}>{t.stuckButton}</button>
    {open && portalTarget && createPortal(<ProblemDialog disabled={disabled} preview={preview} onClose={() => setOpen(false)} onConfirm={onConfirm} />, portalTarget)}
  </>;
}

function ProblemDialog({ disabled, preview, onClose, onConfirm }: { disabled?: boolean; preview: boolean; onClose: () => void; onConfirm: (problem: QuestionProblem) => void | Promise<void> }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.skipAndDeferred;
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<QuestionProblem["kind"]>("technical");
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  const problem = questionProblemSchema.safeParse({ kind, reason });
  async function confirm() {
    if (!problem.success || disabled || pending.current) return;
    pending.current = true; setSaving(true);
    try { await onConfirm(problem.data); onClose(); }
    finally { pending.current = false; setSaving(false); }
  }
  return <dialog className="course-feedback-dialog" ref={dialog} aria-label={t.dialogAria} onClose={onClose} onCancel={event => { if (saving) event.preventDefault(); }} onClick={event => { if (event.target === dialog.current && !saving) onClose(); }}>
    <header className="editor-overlay-header"><h2>{t.dialogTitle}</h2><button type="button" className="text-button" disabled={saving} onClick={onClose}>{t.cancel}</button></header>
    <div className="editor-overlay-body feedback-form">
      <p>{t.intro1}</p>
      <p>{preview ? t.introPreview : t.introLive}</p>
      <p>{t.intro3}</p>
      <fieldset disabled={disabled || saving}>
        <label className="field-label">{t.kindLabel}<select aria-label={t.kindLabel} value={kind} onChange={event => setKind(event.target.value as QuestionProblem["kind"])}><option value="technical">{t.kindTechnical}</option><option value="content">{t.kindContent}</option></select></label>
        <label className="field-label">{t.reasonLabel}<textarea aria-label={t.reasonLabel} autoFocus rows={5} required minLength={10} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} placeholder={t.reasonPlaceholder} /></label>
        <small className="muted">{t.reasonHint}</small>
        <div className="feedback-form-actions"><button type="button" className="button button-primary" disabled={!problem.success} onClick={() => void confirm()}>{saving ? t.saving : preview ? t.confirmPreview : t.confirmLive}</button></div>
      </fieldset>
    </div>
  </dialog>;
}

export function SkippedQuestions({ questions }: { questions: { id: string; prompt: string; areas?: readonly { prompt: string }[]; prompts?: readonly { prompt: string }[] }[] }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.skipAndDeferred;
  if (!questions.length) return null;
  return <section className="quiz-notice" aria-label={t.skippedAria}><p role="status">{questions.length === 1 ? t.skippedOne : t.skippedMany.replace("{count}", String(questions.length))}</p><details><summary>{t.viewSkipped}</summary><ul>{questions.map(question => <li key={question.id}><LatexText>{questionSummaryPrompt(question)}</LatexText></li>)}</ul></details></section>;
}

export function QuestionProblemReports({ reports }: { reports: FeedbackDto["questionReports"] }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.skipAndDeferred;
  if (!reports || !Object.keys(reports).length) return null;
  return <section aria-label={t.reportsAria}><h3>{t.reportsTitle}</h3>{Object.entries(reports).map(([key, report]) => <blockquote className="feedback-original" key={key}><p><strong>{report.kind === "technical" ? t.kindTechnical : t.kindContent}</strong></p><p className="preserve-lines"><LatexText>{report.prompt}</LatexText></p><p className="preserve-lines">{report.reason}</p><small className="muted">{t.reportMeta.replace("{questionId}", report.questionId).replace("{version}", String(report.publicationVersion))}</small></blockquote>)}</section>;
}
