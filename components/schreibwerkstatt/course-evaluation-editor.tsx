"use client";
import { defaultEvaluationForm, type EvaluationForm } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { useConfirm } from "./confirmation-overlay";
import { useId, useState } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { supportedLocales } from "@/lib/schreibwerkstatt/i18n/config";
import { AutoTextarea } from "./auto-textarea";
import { CourseEvaluationFields, type EvaluationAnswers } from "./course-evaluation-fields";
import { EditorHelp } from "./editor-help";

const isUnmodifiedDefault = (form?: EvaluationForm) =>
  !form || supportedLocales.some(loc => JSON.stringify(form) === JSON.stringify(defaultEvaluationForm(loc)));

export function CourseEvaluationEditor({ value, onChange }: { value?: EvaluationForm; onChange: (value: EvaluationForm) => void }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const form = isUnmodifiedDefault(value) ? defaultEvaluationForm(locale) : value!;
  const confirm = useConfirm();
  const fieldId = useId();
  const [view, setView] = useState<"edit" | "preview">("edit");
  function change(id: string, patch: Partial<EvaluationForm["questions"][number]>) { onChange({ ...form, questions: form.questions.map(question => question.id === id ? { ...question, ...patch } : question) }); }
  function move(index: number, direction: -1 | 1) {
    const questions = [...form.questions]; const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    [questions[index], questions[target]] = [questions[target], questions[index]];
    onChange({ ...form, questions });
  }
  return <div className="evaluation-editor">
    <div className="editor-help-heading"><div className="workshop-view-switch evaluation-view-switch" role="group" aria-label={ui.evaluationViewAria}>
      <button type="button" aria-pressed={view === "edit"} aria-controls={`${fieldId}-view`} onClick={() => setView("edit")}>{ui.evaluationEdit}</button>
      <button type="button" aria-pressed={view === "preview"} aria-controls={`${fieldId}-view`} onClick={() => setView("preview")}>{ui.evaluationPreview}</button>
    </div><EditorHelp title={ui.evaluationHelpTitle}><p>{ui.evaluationHelpBody1}</p><p>{ui.evaluationHelpBody2.replace("{options}", ui.agreementOptions.join(" · "))}</p></EditorHelp></div>
    <div className="evaluation-editor-content" id={`${fieldId}-view`}>
    {view === "preview" ? <FeedbackPreview form={form} /> : <>
    <label className="checkbox-label"><input type="checkbox" checked={form.enabled} onChange={event => onChange({ ...form, enabled: event.target.checked })} /><span>{ui.evaluationEnableLabel}</span></label>
    <label className="field-label">{ui.evaluationTitleLabel}<input aria-label={ui.evaluationTitleLabel} maxLength={120} value={form.title} onChange={event => onChange({ ...form, title: event.target.value })} /></label>
    <label className="field-label">{ui.evaluationIntroLabel}<AutoTextarea aria-label={ui.evaluationIntroLabel} maxLength={1000} value={form.description} onChange={event => onChange({ ...form, description: event.target.value })} /></label>
    <ol className="evaluation-editor-questions">{form.questions.map((question, index) => <li key={question.id}>
      <div className="evaluation-question-heading">
        <label htmlFor={`${fieldId}-${question.id}`}>{ui.evaluationQuestionLabel.replace("{number}", String(index + 1))}</label>
        <select aria-label={ui.evaluationTypeAria.replace("{number}", String(index + 1))} title={ui.evaluationTypeTitle} value={question.type} onChange={event => change(question.id, { type: event.target.value as "scale" | "text" })}><option value="scale">{ui.evaluationTypeScale}</option><option value="text">{ui.evaluationTypeText}</option></select>
        <div className="evaluation-editor-actions"><button className="text-button" type="button" aria-label={ui.evaluationMoveUp.replace("{number}", String(index + 1))} disabled={index === 0} onClick={() => move(index, -1)}>↑</button><button className="text-button" type="button" aria-label={ui.evaluationMoveDown.replace("{number}", String(index + 1))} disabled={index === form.questions.length - 1} onClick={() => move(index, 1)}>↓</button><button className="text-button" type="button" aria-label={ui.evaluationRemoveAria.replace("{number}", String(index + 1))} onClick={() => onChange({ ...form, questions: form.questions.filter(item => item.id !== question.id) })}>{ui.evaluationRemove}</button></div>
      </div>
      <AutoTextarea id={`${fieldId}-${question.id}`} aria-label={ui.evaluationQuestionInputAria.replace("{number}", String(index + 1))} maxLength={500} value={question.label} onChange={event => change(question.id, { label: event.target.value })} />
    </li>)}</ol>
    <div className="account-actions"><button className="button button-secondary" type="button" disabled={form.questions.length >= 20} onClick={() => onChange({ ...form, questions: [...form.questions, { id: randomId(), type: "scale", label: ui.evaluationNewStatement, required: false }] })}>{ui.evaluationAddStatement}</button><button className="button button-secondary" type="button" disabled={form.questions.length >= 20} onClick={() => onChange({ ...form, questions: [...form.questions, { id: randomId(), type: "text", label: ui.evaluationNewOpenQuestion, required: false }] })}>{ui.evaluationAddOpenQuestion}</button><button className="text-button" type="button" onClick={async () => { if (await confirm(ui.evaluationResetConfirmBody, { title: ui.evaluationResetConfirmTitle, confirmLabel: ui.evaluationResetConfirmOk })) onChange(defaultEvaluationForm(locale)); }}>{ui.evaluationResetButton}</button></div>
    </>}
    </div>
  </div>;
}

function FeedbackPreview({ form }: { form: EvaluationForm }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const [answers, setAnswers] = useState<EvaluationAnswers>({});
  return <section className="course-evaluation evaluation-preview" aria-label={ui.evaluationPreviewAria}>
    <p className="muted">{ui.evaluationPreviewNote}</p>
    {!form.enabled && <p className="muted">{ui.evaluationDisabledNote}</p>}
    <h3>{form.title || ui.evaluationDefaultTitle}</h3>
    <p className="preserve-lines">{form.description}</p>
    <p className="muted">{ui.evaluationVoluntaryNote}</p>
    <fieldset className="evaluation-fields">
      <CourseEvaluationFields form={form} answers={answers} onChange={(id, value) => setAnswers(current => ({ ...current, [id]: value }))} />
      {!form.questions.length && <p>{ui.evaluationEmptyQuestions}</p>}
      <button className="button button-primary" type="button" disabled>{ui.evaluationSubmitButton}</button>
    </fieldset>
  </section>;
}
