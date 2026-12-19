"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LearningSummary } from "@/lib/schreibwerkstatt/domain/learning";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CourseFeedback } from "./course-feedback";

type LibraryPage = { courses: LearningSummary[]; total: number; nextOffset: number | null; offset: number; requestKey: string };

export function LearningLibrary({ labels, limit }: { labels: Dictionary["learning"]; limit?: number }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).platformUi.learningAndPreview;
  const [page, setPage] = useState<LibraryPage | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const pageSize = limit ?? 20;
  const requestKey = JSON.stringify([offset, query, pageSize, retry]);
  const pending = settledKey !== requestKey;
  const error = !pending && failedKey === requestKey;
  const current = page?.requestKey === requestKey;
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(offset), limit: String(pageSize), q: query });
    const timer = setTimeout(() => { void fetch(`/api/schreibwerkstatt/enrollments?${params}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) {
        setPage({ courses: result.courses, total: result.total ?? result.courses.length, nextOffset: result.nextOffset ?? null, offset, requestKey });
        setFailedKey(null);
        setSettledKey(requestKey);
      }
    }).catch(() => { if (!controller.signal.aborted) { setFailedKey(requestKey); setSettledKey(requestKey); } });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [offset, query, pageSize, requestKey]);
  return <section className="learning-library">
    <h2>{labels.myCourses}</h2>
    {!limit && <label className="field-label">{ui.searchCourses}<input type="search" value={query} maxLength={200} onChange={event => { setQuery(event.target.value); setOffset(0); }} /></label>}
    {error && <div className="form-error" role="alert"><p>{labels.unavailable}</p><button type="button" className="button button-secondary" onClick={() => setRetry(value => value + 1)}>{labels.loadRetry}</button></div>}
    {pending && <p role="status">{labels.loading}</p>}
    {page && !current && <p className="muted">{labels.previousResults}</p>}
    <div aria-busy={pending}>
      {page && (!page.courses.length ? <p className="muted">{labels.empty}</p> : <ul className="account-draft-list">{page.courses.map((course) => <li key={course.id}><div><h3>{course.title}</h3><p className="muted">{labels.progress.replace("{done}", String(course.completedLessonIds.length)).replace("{total}", String(course.totalLessons))}</p><progress value={course.percent} max={100} aria-label={course.title} />{Boolean(course.weakCount || course.reviewDueCount) && <p>{labels.reviewCounts.replace("{weak}", String(course.weakCount ?? 0)).replace("{due}", String(course.reviewDueCount ?? 0))}</p>}{course.nextReviewAt && <p className="muted">{labels.quiz.nextReview.replace("{date}", new Date(course.nextReviewAt).toLocaleDateString(formatLocale(locale)))}</p>}</div><div className="account-actions"><Link className="underlined-link" prefetch={false} href={`/schreibwerkstatt/lernen/${course.slug}`}>{labels.continue}</Link>{course.reviewLessonId && <Link className="underlined-link" prefetch={false} href={`/schreibwerkstatt/lernen/${course.slug}/${course.reviewLessonId}`}>{labels.practice}</Link>}<CourseFeedback courseId={course.id} title={course.title} /></div></li>)}</ul>)}
    </div>
    {!limit && page && <nav className="account-actions" aria-label={ui.paginationAria}>
      <button type="button" className="button button-secondary" disabled={!current || pending || page.offset === 0} onClick={() => setOffset(Math.max(0, page.offset - pageSize))}>{ui.previous}</button>
      <p role="status">{ui.pageStatus.replace("{total}", String(page.total)).replace("{page}", String(Math.floor(page.offset / pageSize) + 1)).replace("{pages}", String(Math.max(1, Math.ceil(page.total / pageSize))))}</p>
      <button type="button" className="button button-secondary" disabled={!current || pending || page.nextOffset === null} onClick={() => { if (page.nextOffset !== null) setOffset(page.nextOffset); }}>{ui.next}</button>
    </nav>}
    {limit && <Link href="/schreibwerkstatt/konto/lernen" className="underlined-link">{ui.viewAllAndCertificates}</Link>}
  </section>;
}
