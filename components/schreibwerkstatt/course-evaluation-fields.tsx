"use client";

import { useId } from "react";
import { agreementOptions, type EvaluationForm } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { AutoTextarea } from "./auto-textarea";

export type EvaluationAnswers = Record<string, string | number | undefined>;

export function CourseEvaluationFields({ form, answers, onChange }: {
  form: EvaluationForm;
  answers: EvaluationAnswers;
  onChange: (id: string, value: string | number | undefined) => void;
}) {
  const fieldId = useId();
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  return <>{form.questions.map(question => question.type === "scale" ? <fieldset className="evaluation-scale" key={question.id}>
    <legend>{question.label}</legend>
    <div className="evaluation-options">{agreementOptions.map((option, index) => <label key={option.value}>
      <input type="radio" name={`${fieldId}-${question.id}`} value={option.value} checked={answers[question.id] === option.value} onChange={() => onChange(question.id, option.value)} />
      <span>{ui.agreementOptions[index] ?? option.label}</span>
    </label>)}</div>
    {answers[question.id] !== undefined && <button type="button" className="text-button" onClick={() => onChange(question.id, undefined)}>{ui.evaluationClearSelection}</button>}
  </fieldset> : <label className="field-label" key={question.id}>{question.label}
    <AutoTextarea maxLength={4000} value={typeof answers[question.id] === "string" ? answers[question.id] : ""} onChange={event => onChange(question.id, event.target.value)} />
  </label>)}</>;
}
