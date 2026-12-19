"use client";

import { useEffect, useState, type FormEvent } from "react";
import { messageCategories, type MessageCourse } from "@/lib/schreibwerkstatt/domain/messages";
import type { AccountUser } from "@/lib/schreibwerkstatt/account-client";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { messageRequest as request, messageJson as json } from "@/lib/schreibwerkstatt/message-client";

export function MessageComposer({ user, initialCourseId, onCancel, onSent }: { user: AccountUser; initialCourseId: string; onCancel: () => void; onSent: (id: string) => void }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.messages;
  const canContactAdmin = !user.managedStudent && user.roles.some(role => role === "creator" || role === "admin");
  const [target, setTarget] = useState<"creator" | "admin">(canContactAdmin && !initialCourseId ? "admin" : "creator");
  const [courseId, setCourseId] = useState(initialCourseId);
  const [category, setCategory] = useState<keyof typeof messageCategories>("question");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [courses, setCourses] = useState<MessageCourse[]>([]);
  const [q, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [seed, setSeed] = useState(initialCourseId);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState(target === "creator");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [courseError, setCourseError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (target !== "creator") return;
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(offset), q, ...(seed ? { courseId: seed } : {}) });
    const timer = setTimeout(() => {
      setLoading(true); setCourseError("");
      void request<{ courses: MessageCourse[]; nextOffset: number | null }>(`/api/schreibwerkstatt/messages/courses?${params}`, { signal: controller.signal }, t).then(data => {
        if (!controller.signal.aborted) { setCourses(data.courses); setNextOffset(data.nextOffset); setCourseId(current => data.courses.some(course => course.id === current) ? current : data.courses[0]?.id ?? ""); }
      }).catch(failure => { if (!controller.signal.aborted) { setCourses([]); setCourseId(""); setCourseError(failure instanceof Error ? failure.message : t.composerCoursesError); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [target, offset, q, seed, retry, t]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending || (target === "creator" && (loading || !courseId))) return;
    setPending(true); setError("");
    try {
      const data = await request<{ id: string }>("/api/schreibwerkstatt/messages", json("POST", { target, ...(target === "creator" ? { courseId } : {}), category, subject: subject.trim(), text: text.trim() }), t);
      onSent(data.id);
    } catch (failure) { setError(failure instanceof Error ? failure.message : t.composerSendError); setPending(false); }
  }
  return <form className="message-form" onSubmit={send}><h2>{t.composerTitle}</h2><fieldset disabled={pending}>
    <label className="field-label">{t.recipientLabel}<select value={target} onChange={event => { setLoading(true); setTarget(event.target.value as "creator" | "admin"); }}><option value="creator">{t.recipientCreator}</option>{canContactAdmin && <option value="admin">{t.recipientAdmin}</option>}</select></label>
    {target === "creator" && <div className="message-course-picker"><label className="field-label">{t.searchCourses}<input type="search" maxLength={200} value={q} onChange={event => { setLoading(true); setQuery(event.target.value); setOffset(0); setSeed(""); setCourseId(""); }} /></label>
      {loading ? <p role="status">{t.loadingCourses}</p> : <label className="field-label">{t.courseLabel}<select required value={courseId} onChange={event => setCourseId(event.target.value)}><option value="">{t.selectCourse}</option>{courses.map(course => <option key={course.id} value={course.id}>{course.title} · {course.creatorName}</option>)}</select></label>}
      {courseError && <div role="alert"><p className="form-error">{courseError}</p><button className="text-button" type="button" onClick={() => { setLoading(true); setSeed(""); setRetry(value => value + 1); }}>{t.reloadCourses}</button></div>}
      {!loading && !courseError && !courses.length && <p className="muted">{t.noCoursesFound}</p>}
      {(offset > 0 || nextOffset !== null) && <div className="account-actions"><button className="text-button" type="button" disabled={offset === 0 || loading} onClick={() => { setLoading(true); setOffset(value => Math.max(0, value - 20)); }}>{t.previousCourses}</button><button className="text-button" type="button" disabled={nextOffset === null || loading} onClick={() => { if (nextOffset !== null) { setLoading(true); setOffset(nextOffset); } }}>{t.moreCourses}</button></div>}
    </div>}
    <label className="field-label">{t.categoryLabel}<select value={category} onChange={event => setCategory(event.target.value as keyof typeof messageCategories)}>{(Object.keys(messageCategories) as (keyof typeof messageCategories)[]).map(value => <option key={value} value={value}>{ui.messageCategories[value]}</option>)}</select></label>
    <label className="field-label">{t.subjectLabel}<input required maxLength={160} value={subject} onChange={event => setSubject(event.target.value)} /></label>
    <label className="field-label">{t.messageLabel}<textarea required rows={6} maxLength={5000} value={text} onChange={event => setText(event.target.value)} /></label><small className="muted">{t.charCount.replace("{count}", String(text.length))}</small>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="account-actions"><button className="button button-primary" type="submit" disabled={pending || !subject.trim() || !text.trim() || (target === "creator" && (loading || !courseId))}>{pending ? t.sending : t.send}</button><button className="button button-secondary" type="button" onClick={onCancel}>{t.cancel}</button></div>
  </fieldset></form>;
}
