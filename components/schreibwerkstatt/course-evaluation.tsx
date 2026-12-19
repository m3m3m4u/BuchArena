"use client";
import { useEffect, useState, type FormEvent } from "react";
import { type EvaluationAnswer, type EvaluationResponse, type EvaluationStatus } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CourseEvaluationFields, type EvaluationAnswers } from "./course-evaluation-fields";

export function CourseEvaluation({ slug }: { slug: string }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.learnerEvaluation;
  const [data, setData] = useState<EvaluationStatus | null>(null);
  const [answers, setAnswers] = useState<EvaluationAnswers>({});
  const [error, setError] = useState(""); const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false); const [reload, setReload] = useState(0); const [conflict, setConflict] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/schreibwerkstatt/learning/${slug}/evaluation`, { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const next: EvaluationStatus = await response.json();
      if (!controller.signal.aborted) { setData(next); setAnswers(Object.fromEntries((next.response?.answers ?? []).map(answer => [answer.questionId, answer.value]))); setError(""); setSaved(Boolean(next.response)); setConflict(false); }
    }).catch(() => { if (!controller.signal.aborted) setError(t.loadError); });
    return () => controller.abort();
  }, [slug, reload, t.loadError]);
  function change(id: string, value: string | number | undefined) { setAnswers(current => ({ ...current, [id]: value })); setSaved(false); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!data || pending || conflict) return;
    setPending(true); setError(""); setSaved(false);
    const values: EvaluationAnswer[] = data.form.questions.flatMap(question => {
      const value = answers[question.id];
      return value === undefined || (typeof value === "string" && !value.trim()) ? [] : [{ questionId: question.id, value }];
    });
    try {
      const response = await fetch(`/api/schreibwerkstatt/learning/${slug}/evaluation`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: data.response?.version ?? 0, formId: data.formId, answers: values }) });
      const result: { response: EvaluationResponse; error?: string } = await response.json();
      if (!response.ok) { if (response.status === 409) setConflict(true); throw new Error(result.error || t.saveError); }
      setData({ ...data, response: result.response }); setSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : t.saveError); }
    finally { setPending(false); }
  }
  if (data && (!data.form.enabled || !data.eligible)) return null;
  return <section className="course-evaluation" aria-label={t.ariaLabel}><h2>{data?.form.title || t.defaultTitle}</h2>
    {!data && !error && <p role="status">{t.loading}</p>}
    {error && <div role="alert"><p className="form-error">{error}</p>{(!data || conflict) && <button className="text-button" type="button" onClick={() => setReload(value => value + 1)}>{conflict ? t.reloadConflict : t.retry}</button>}{conflict && <p className="muted">{t.conflictHint}</p>}</div>}
    {data && <form onSubmit={save}><p className="preserve-lines">{data.form.description}</p><p className="muted">{t.voluntaryNote}</p><fieldset disabled={pending || conflict} className="evaluation-fields">
      <CourseEvaluationFields form={data.form} answers={answers} onChange={change} />
      <button className="button button-primary" type="submit" disabled={pending || saved}>{pending ? t.saving : data.response ? t.update : t.submit}</button>
    </fieldset>{saved && <p role="status">{t.savedNote}</p>}</form>}
  </section>;
}
