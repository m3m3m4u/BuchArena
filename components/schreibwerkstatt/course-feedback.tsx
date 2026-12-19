"use client";

import { useRef, useState, type FormEvent } from "react";
import { QuestionProblemReports } from "./skip-question";
import { feedbackCategories, feedbackInputSchema, type FeedbackDto, type FeedbackInput } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";

export function CourseFeedback({ courseId, title, lessonId = null, lessonTitle, buttonLabel, initialMessage }: { courseId: string; title: string; lessonId?: string | null; lessonTitle?: string; buttonLabel?: string; initialMessage?: string }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.learnerFeedback;
  const dialog = useRef<HTMLDialogElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [feedback, setFeedback] = useState<FeedbackDto | null>(null);
  const [category, setCategory] = useState<FeedbackInput["category"]>("general");
  const [rating, setRating] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const path = `/api/schreibwerkstatt/enrollments/${courseId}/feedback`;
  async function load() {
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    setLoading(true); setLoaded(false); setError(""); setSaved(false);
    try {
      const response = await fetch(`${path}${lessonId ? `?lessonId=${lessonId}` : ""}`, { cache: "no-store", signal: abort.signal });
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? t.authError : t.loadError);
      const result = await response.json() as { feedback: FeedbackDto | null };
      if (abort.signal.aborted) return;
      setFeedback(result.feedback); setCategory(initialMessage ? "issue" : result.feedback?.category ?? "general"); setRating(result.feedback?.rating ? String(result.feedback.rating) : ""); setMessage(initialMessage && !result.feedback?.message.includes(initialMessage.trim()) ? [result.feedback?.message, initialMessage].filter(Boolean).join("\n\n") : result.feedback?.message ?? ""); setLoaded(true);
    } catch (error) { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : t.loadError); }
    finally { if (!abort.signal.aborted) setLoading(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loaded || saving) return;
    const input = feedbackInputSchema.safeParse({ version: feedback?.version ?? 0, lessonId, category, rating: rating ? Number(rating) : null, message });
    if (!input.success) { setError(t.validationError); return; }
    setSaving(true); setSaved(false); setError("");
    try {
      const response = await fetch(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input.data) });
      if (!response.ok) throw new Error(response.status === 409 ? t.conflictError : t.saveError);
      setFeedback((await response.json()).feedback); setSaved(true);
    } catch (error) { setError(error instanceof Error ? error.message : t.saveError); }
    finally { setSaving(false); }
  }
  return <>
    <button className="text-button" type="button" onClick={() => { dialog.current?.showModal(); void load(); }}>{buttonLabel ?? t.defaultButton}</button>
    <dialog className="course-feedback-dialog" ref={dialog} aria-label={t.title} onClose={() => controller.current?.abort()}>
      <header className="editor-overlay-header"><h2>{t.title}</h2><button type="button" className="text-button" onClick={() => dialog.current?.close()}>{t.close}</button></header>
      <div className="editor-overlay-body">
        <p><strong>{title}</strong>{lessonTitle && <span className="feedback-context">{t.lessonPrefix.replace("{title}", lessonTitle)}</span>}</p>
        <p className="muted">{t.privacyNote}</p>
        {loading && <p role="status">{t.loading}</p>}
        {loaded && <form className="feedback-form" onSubmit={save}><fieldset disabled={saving}>
          <div className="feedback-form-options"><label className="field-label">{t.kindLabel}<select aria-label={t.kindLabel} value={category} onChange={event => { setCategory(event.target.value as FeedbackInput["category"]); setSaved(false); }}>{feedbackCategories.map(value => <option key={value} value={value}>{ui.categories[value]}</option>)}</select></label>
            <label className="field-label">{t.ratingLabel}<select aria-label={t.ratingLabel} value={rating} onChange={event => { setRating(event.target.value); setSaved(false); }}><option value="">{t.noRating}</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{t.ratingOption.replace("{value}", String(value))}</option>)}</select></label></div>
          <label className="field-label">{t.messageLabel}<textarea aria-label={t.messageLabel} rows={5} required minLength={3} maxLength={4000} value={message} onChange={event => { setMessage(event.target.value); setSaved(false); }} /></label>
          <div className="feedback-form-actions"><button className="button button-primary" type="submit">{saving ? t.saving : feedback ? t.update : t.save}</button>{feedback && <small className="muted">{t.statusPrefix.replace("{status}", ui.statuses[feedback.status])}</small>}</div>
        </fieldset></form>}
        <QuestionProblemReports reports={feedback?.questionReports} />
        {saved && <p role="status">{t.savedNote}</p>}
        {feedback?.reply && <section className="feedback-author-reply"><h3>{t.authorReplyTitle}</h3><p className="preserve-lines">{feedback.reply.message}</p><small className="muted">{new Date(feedback.reply.updatedAt).toLocaleString(formatLocale(locale))}</small></section>}
        {error && <div role="alert"><p className="form-error">{error}</p><button type="button" className="text-button" onClick={() => void load()}>{t.reloadCurrent}</button></div>}
      </div>
    </dialog>
  </>;
}
