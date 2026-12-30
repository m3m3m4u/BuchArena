"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { progressSummary, type LearningLesson, type LearningProgress } from "@/lib/schreibwerkstatt/domain/learning";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LessonInputs } from "./lesson-inputs";
import { Icon } from "./icon";
import { LearningQuiz } from "./learning-quiz";
import type { LearningQuiz as Quiz, QuizCommand } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import { CourseCertificate } from "./certificates";
import type { LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { OrderedLessonStudy } from "./ordered-lesson-study";
import { PrivacySettingsButton } from "./cookie-preferences";
import { CourseFeedback } from "./course-feedback";
import { CourseEvaluation } from "./course-evaluation";

type Patch = { completed?: boolean; videoPositions?: Record<string, number> };
type SaveCommand = Patch | QuizCommand;
export function LearningPlayer({ initial, labels, playerLabels, quizLabels, certificateLabels }: { initial: LearningLesson; labels: Dictionary["learning"]; playerLabels: Dictionary["player"]; quizLabels: Dictionary["workshop"]["quiz"]; certificateLabels: Dictionary["certificates"] }) {
  const [progress, setProgress] = useState(initial.progress);
  const [contentComplete, setContentComplete] = useState(false);
  const [quiz, setQuiz] = useState(initial.quiz);
  const [course, setCourse] = useState(initial.course);
  const [saving, setSaving] = useState(false);
  const [grading, setGrading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const current = useRef(initial.progress);
  const blocked = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const failed = useRef<SaveCommand | null>(null);
  const lessons = course.lessons;
  const index = lessons.findIndex((lesson) => lesson.id === initial.lesson.id);
  const previous = lessons[index - 1];
  const next = lessons[index + 1];
  const path = `/api/schreibwerkstatt/learning/${course.slug}/${initial.lesson.id}`;
  const questionsPending = Boolean(quiz && quiz.state.phase !== "complete");
  const questionsPendingRef = useRef(questionsPending);
  questionsPendingRef.current = questionsPending;
  const finishedTrailingContentRef = useRef(false);

  function save(patch: SaveCommand): Promise<void> {
    if (blocked.current) return Promise.resolve();
    setSaving(true);
    queue.current = queue.current.then(async () => {
      if (blocked.current) return;
      setSaving(true); setError("");
      let command = patch;
      try {
        while (true) {
          const task = command;
          const isQuiz = "action" in task;
          const isAi = isQuiz && task.action === "aiGrade";
          setGrading(isAi);
          if (isQuiz) setAiError("");
          const response = await fetch(isQuiz ? `${path}/quiz` : path, { method: isQuiz ? "POST" : "PUT", keepalive: !isQuiz, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...task, version: current.current.version, publicationVersion: course.publicationVersion }) });
          if (response.status === 409) { blocked.current = true; setConflict(true); throw new Error(labels.conflict); }
          if (!response.ok) {
            if (isAi) { setAiError(response.status === 429 ? labels.quiz.aiLimited : labels.quiz.aiUnavailable); break; }
            throw new Error(labels.saveFailed);
          }
          const result = await response.json() as { progress: LearningProgress; quiz?: Quiz | null };
          current.current = result.progress; setProgress(result.progress); failed.current = null;
          if (result.quiz !== undefined) setQuiz((previous) => result.quiz && previous && !(isQuiz && (task.action === "restart" || task.action === "review")) ? { ...result.quiz, items: result.quiz.items.map(item => previous.items.find(saved => saved.id === item.id) ?? item) } : result.quiz ?? null);
          setCourse((course) => {
            const completed = course.completedLessonIds.filter((id) => id !== initial.lesson.id);
            if (result.progress.completed) completed.push(initial.lesson.id);
            return { ...course, ...progressSummary(lessons.map((lesson) => lesson.id), completed, initial.lesson.id) };
          });
          if (isQuiz && task.action === "answer" && result.quiz?.aiAvailable && result.quiz.state.active[0] === task.questionId && result.quiz.items.find((item) => item.id === result.quiz?.state.active[0])?.type === "freeText") {
            command = { action: "aiGrade", questionId: task.questionId }; continue;
          }
          if (isQuiz && result.quiz?.state.phase === "complete" && !result.progress.completed && finishedTrailingContentRef.current) {
            finishedTrailingContentRef.current = false;
            command = { completed: true }; continue;
          }
          break;
        }
      } catch (error) {
        if ("action" in command && command.action === "aiGrade" && !blocked.current) setAiError(labels.quiz.aiUnavailable);
        else { failed.current = command; blocked.current = true; setError(error instanceof Error ? error.message : labels.saveFailed); }
      }
      finally { setSaving(false); setGrading(false); }
    });
    return queue.current;
  }
  const sequence = initial.lesson.sequence ?? [];
  const renderInputs = (blocks: LessonInput[]) => <LessonInputs blocks={blocks} glossary={initial.glossary} labels={playerLabels} idPrefix={`learn-${initial.lesson.id}`} videoPositions={progress.videoPositions} onVideoPosition={(id, seconds) => { if (Number.isFinite(seconds)) void save({ videoPositions: { [id]: seconds } }); }} />;
  const renderQuiz = (hasInformation: boolean) => quiz && <LearningQuiz quiz={quiz} labels={quizLabels} learningLabels={labels.quiz} disabled={saving || Boolean(error) || conflict} grading={grading} aiError={aiError} onAction={save} feedbackContext={{ courseId: course.id, title: course.title, lessonId: initial.lesson.id, lessonTitle: initial.lesson.title }} contentId={`learn-${initial.lesson.id}`} hasInformation={hasInformation} />;
  return <div className="study-session learning-focus">
    <div className="study-toolbar"><Link className="back-link" href={`/schreibwerkstatt/kurse/${course.slug}`}>{labels.backToCourse}</Link><div className="study-toolbar-actions"><Link className="underlined-link" href={`/schreibwerkstatt/konto/nachrichten?kurs=${course.id}`}>{labels.contactCreator}</Link><CourseFeedback courseId={course.id} title={course.title} lessonId={initial.lesson.id} lessonTitle={initial.lesson.title} /><PrivacySettingsButton /></div></div>
    <details className="study-course-menu"><summary>{labels.courseMenuSummary}</summary>
      <aside className="learning-sidebar"><p className="eyebrow">{labels.title}</p><h2>{course.title}</h2><p>{labels.progress.replace("{done}", String(course.completedLessonIds.length)).replace("{total}", String(course.totalLessons))}</p><progress value={course.percent} max={100} aria-label={labels.courseProgress} />
        <nav className="curriculum" aria-label={labels.contents}><ul>{lessons.map((lesson) => <li key={lesson.id} className={lesson.id === initial.lesson.id ? "is-current" : ""}>{<Link prefetch={false} href={`/schreibwerkstatt/lernen/${course.slug}/${lesson.id}`} aria-current={lesson.id === initial.lesson.id ? "page" : undefined}><Icon name={course.completedLessonIds.includes(lesson.id) ? "check" : "play"} /><span>{lesson.title}</span>{course.completedLessonIds.includes(lesson.id) && <span className="sr-only">{labels.completed}</span>}</Link>}</li>)}</ul></nav>
        <Link className="underlined-link" href="/schreibwerkstatt/konto/lernen">{labels.myCourses}</Link>
      </aside>
    </details>
    <div className="learning-layout">
      <article className="learning-lesson"><p className="small-label">{labels.lessonNumber.replace("{number}", String(index + 1)).replace("{total}", String(lessons.length))}</p><h1 className="detail-title">{initial.lesson.title}</h1>
        <OrderedLessonStudy blocks={initial.lesson.blocks} sequence={sequence} activeQuestionId={quiz?.state.active[0]} complete={!quiz || quiz.state.phase === "complete" || quiz.state.phase === "deferred"} answered={Boolean(quiz?.answers[quiz?.state.active[0] ?? ""])} contentId={`learn-${initial.lesson.id}`} renderBlocks={renderInputs} renderQuiz={renderQuiz} onContentComplete={setContentComplete} onFinishContent={() => {
          if (questionsPendingRef.current) {
            finishedTrailingContentRef.current = true;
            return;
          }
          if (!current.current.completed) void save({ completed: true });
        }} />
          {error && <div className="form-error" role="alert"><p>{error}</p>{conflict ? <button className="text-button" type="button" onClick={() => window.location.reload()}>{labels.reload}</button> : <button className="text-button" type="button" onClick={() => { const patch = failed.current; blocked.current = false; if (patch) save(patch); }}>{labels.retry}</button>}</div>}
        {(!questionsPending || quiz?.state.phase === "deferred") && contentComplete && <footer className="learning-actions">
          {!questionsPending && <button className="button button-primary" type="button" disabled={saving || Boolean(error) || conflict || (!progress.completed && questionsPending)} onClick={() => save({ completed: !progress.completed })}>{progress.completed ? labels.markIncomplete : labels.markComplete}</button>}
          {questionsPending && <p className="muted">{labels.answerQuestionsHint}</p>}
          <p role="status">{saving ? labels.saving : error ? labels.unsaved : progress.version > 0 ? labels.saved : labels.progressHint}</p>

          {course.percent === 100 && <p className="learning-complete">{labels.allCompleted}</p>}
          {course.percent === 100 && <CourseCertificate slug={course.slug} version={progress.version} labels={certificateLabels} />}
          <nav className="lesson-pagination" aria-label={labels.lessonNavigation}>{previous && (questionsPending && quiz?.state.phase !== "deferred" ? <button className="button button-secondary" type="button" disabled>{labels.previous}</button> : <Link className="button button-secondary" prefetch={false} href={`/schreibwerkstatt/lernen/${course.slug}/${previous.id}`}>{labels.previous}</Link>)}{next && (questionsPending && quiz?.state.phase !== "deferred" ? <button className="button button-secondary" type="button" disabled>{labels.next}</button> : <Link className="button button-secondary" prefetch={false} href={`/schreibwerkstatt/lernen/${course.slug}/${next.id}`}>{labels.next}</Link>)}</nav>
        </footer>}
        {course.percent === 100 && !next && <CourseEvaluation slug={course.slug} />}
      </article>
    </div>
  </div>;
}
