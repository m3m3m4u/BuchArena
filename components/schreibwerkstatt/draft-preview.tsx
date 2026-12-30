"use client";

import { useCallback, useRef, useState } from "react";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { isQuestionReady } from "@/lib/schreibwerkstatt/domain/quiz";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LessonInputs } from "./lesson-inputs";
import { QuizPreview, type PreviewQuizSession } from "./quiz-preview";
import { Icon } from "./icon";
import { hasTrailingInputs, lessonSequence } from "@/lib/schreibwerkstatt/domain/lesson-sequence";
import type { LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { OrderedLessonStudy } from "./ordered-lesson-study";
import { PrivacySettingsButton } from "./cookie-preferences";
import { hasPublicYouTubeVideos, publicLessonBlocks } from "@/lib/schreibwerkstatt/domain/lesson-access";

export function DraftPreview({ draft, lessonId, initialBlockId, selectLesson, labels, playerLabels }: {
  draft: LocalDraft; lessonId?: string; initialBlockId?: string; selectLesson: (id: string) => void;
  labels: Dictionary["workshop"]; playerLabels: Dictionary["player"];
}) {
  const [audience, setAudience] = useState<"enrolled" | "guest">("enrolled");
  const [run, setRun] = useState(0);
  const [contentComplete, setContentComplete] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);
  const [quizSessions, setQuizSessions] = useState<Record<string, PreviewQuizSession>>({});
  const [videoPositions, setVideoPositions] = useState<Record<string, number>>({});
  const previousPhases = useRef<Record<string, string | undefined>>({});
  const finishedTrailingContent = useRef<Record<string, boolean>>({});
  const preview = labels.preview;
  const lessons = draft.lessons;
  const lesson = lessons.find((item) => item.id === lessonId) ?? lessons[0];
  const index = lessons.findIndex((item) => item.id === lesson?.id);
  const locked = audience === "guest" && !lesson?.isPreview;
  const freeVideos = lesson && locked ? publicLessonBlocks(lesson) : [];
  const done = lessons.filter((item) => completed.includes(item.id)).length;
  const selectedId = lesson?.id;
  function updateQuiz(session: PreviewQuizSession) {
    if (!selectedId) return;
    const prevPhase = previousPhases.current[selectedId];
    previousPhases.current[selectedId] = session.state.phase;
    setQuizSessions((current) => current[selectedId]?.state === session.state && current[selectedId]?.started === session.started ? current : { ...current, [selectedId]: session });
    if (
      audience === "enrolled" &&
      lesson &&
      prevPhase !== "complete" &&
      session.state.phase === "complete" &&
      !lesson.questions.some((q) => !isQuestionReady(q)) &&
      (!hasTrailingInputs(lessonSequence(lesson)) || finishedTrailingContent.current[selectedId])
    ) {
      finishedTrailingContent.current[selectedId] = false;
      setCompleted((current) => current.includes(selectedId) ? current : [...current, selectedId]);
    }
    if (session.state.phase !== "complete") setCompleted((current) => current.includes(selectedId) ? current.filter((id) => id !== selectedId) : current);
  }
  const updatePosition = useCallback((id: string, seconds: number) => setVideoPositions((current) => ({ ...current, [id]: seconds })), []);
  const requiresQuiz = Boolean(lesson?.questions.length);
  const blockLessonChange = audience === "enrolled" && Boolean(requiresQuiz && quizSessions[lesson?.id ?? ""]?.state.phase !== "complete" && quizSessions[lesson?.id ?? ""]?.state.phase !== "deferred");
  const questionIds = lesson?.questions.map((question) => question.id) ?? [];
  const sequence = lesson ? lessonSequence(lesson) : [];
  const session = lesson ? quizSessions[lesson.id] : undefined;
  const activeQuestionId = session?.state.active[0] ?? questionIds[0];
  const renderInputs = (blocks: LessonInput[]) => lesson && <LessonInputs key={`${lesson.id}-${run}`} blocks={blocks} glossary={draft.glossary.filter((term) => term.term.trim() && term.definition.trim())} labels={playerLabels} idPrefix={`draft-${lesson.id}`} videoPositions={videoPositions} onVideoPosition={updatePosition} />;
  const renderQuiz = (hasInformation: boolean) => lesson && <QuizPreview key={`${lesson.id}-${run}`} questions={lesson.questions} labels={labels.quiz} contentId={`lesson-content-${lesson.id}`} hasInformation={hasInformation} initialSession={session} onSessionChange={updateQuiz} />;
  return <section className="draft-preview study-session" aria-label={labels.previewTitle}>
    <div className="creator-learning-preview">
      {lesson ? <article className="learning-lesson draft-lesson-preview"><p className="small-label">{preview.lessonPosition.replace("{current}", String(index + 1)).replace("{total}", String(lessons.length))}</p><h1 className="detail-title">{lesson.title || labels.untitledLesson}</h1>{freeVideos.length > 0 && <><p>{preview.freeYoutube}</p><LessonInputs blocks={freeVideos} glossary={[]} labels={playerLabels} idPrefix={`draft-public-${lesson.id}`} /></>}{locked ? <div className="preview-locked"><Icon name="lock" /><h4>{freeVideos.length ? preview.lockedPartial : preview.lockedFull}</h4><p>{preview.lockedHint}</p><button className="button button-primary" type="button" onClick={() => setAudience("enrolled")}>{preview.simulateEnrollment}</button></div> : <OrderedLessonStudy key={`${lesson.id}-${run}-${initialBlockId ?? ""}`} blocks={lesson.blocks} sequence={sequence} activeQuestionId={activeQuestionId} complete={!requiresQuiz || session?.state.phase === "complete" || session?.state.phase === "deferred"} answered={session?.state.phase === "feedback" || (session?.state.round ?? 1) > 1} contentId={`lesson-content-${lesson.id}`} initialBlockId={initialBlockId} renderBlocks={renderInputs} renderQuiz={renderQuiz} onContentComplete={setContentComplete} onFinishContent={() => {
        if (audience !== "enrolled" || !lesson) return;
        if (requiresQuiz && quizSessions[lesson.id]?.state.phase !== "complete") {
          finishedTrailingContent.current[lesson.id] = true;
          return;
        }
        if (!lesson.questions.some((q) => !isQuestionReady(q))) {
          setCompleted((current) => current.includes(lesson.id) ? current : [...current, lesson.id]);
        }
      }} />}
      {!blockLessonChange && contentComplete && <footer className="learning-actions">{audience === "enrolled" && <><button className="button button-primary" type="button" disabled={!completed.includes(lesson.id) && (lesson.questions.some((question) => !isQuestionReady(question)) || Boolean(requiresQuiz && quizSessions[lesson.id]?.state.phase !== "complete"))} onClick={() => setCompleted((current) => current.includes(lesson.id) ? current.filter((id) => id !== lesson.id) : [...current, lesson.id])}>{completed.includes(lesson.id) ? preview.markIncomplete : preview.markComplete}</button>{requiresQuiz && quizSessions[lesson.id]?.state.phase !== "complete" && !completed.includes(lesson.id) && <p className="muted">{preview.answerQuestionsFirst}</p>}{done === lessons.length && <p role="status">{preview.allCompleted}</p>}</>}<nav className="lesson-pagination" aria-label={preview.paginationLabel}>{index > 0 && <button type="button" className="button button-secondary" disabled={blockLessonChange} onClick={() => selectLesson(lessons[index - 1].id)}>{preview.previous}</button>}{index < lessons.length - 1 && <button type="button" className="button button-secondary" disabled={blockLessonChange} onClick={() => selectLesson(lessons[index + 1].id)}>{preview.next}</button>}</nav></footer>}
      </article> : <div className="learning-lesson draft-lesson-preview"><p className="draft-empty">{labels.emptyPreview}</p></div>}
      <aside className="draft-preview-sidebar" aria-label={preview.sidebarLabel}>
        <p className="small-label">{preview.contents}{lesson ? ` · ${index + 1} / ${lessons.length}` : ""}</p>
        <h2>{draft.title || labels.untitledCourse}</h2>
        {draft.summary && <p className="preview-sidebar-summary">{draft.summary}</p>}
        {lesson && audience === "enrolled" && <div className="preview-sidebar-progress"><p role="status">{preview.progress.replace("{done}", String(done)).replace("{total}", String(lessons.length))}</p><progress value={done} max={lessons.length} aria-label={preview.progressAria} /></div>}
        {lesson && <nav className="curriculum" aria-label={preview.curriculumLabel}><ul>{lessons.map((item) => <li key={item.id} className={item.id === lesson.id ? "is-current" : ""}><button className="preview-curriculum-link" type="button" aria-current={item.id === lesson.id ? "page" : undefined} onClick={() => selectLesson(item.id)}><Icon name={audience === "guest" && !item.isPreview && !hasPublicYouTubeVideos(item) ? "lock" : completed.includes(item.id) ? "check" : "play"} /><span>{item.title || labels.untitledLesson}</span>{audience === "guest" && !item.isPreview && !hasPublicYouTubeVideos(item) && <span className="lesson-status">{preview.lockedBadge}</span>}</button></li>)}</ul></nav>}
        <section className="preview-sidebar-options" aria-label={preview.settingsTitle}>
          <h3>{preview.settingsTitle}</h3>
          <p className="muted">{preview.settingsNote}</p>
          <div className="workshop-view-switch" role="group" aria-label={preview.audienceLabel}>
            <button type="button" aria-pressed={audience === "enrolled"} onClick={() => setAudience("enrolled")}>{preview.enrolled}</button>
            <button type="button" aria-pressed={audience === "guest"} onClick={() => setAudience("guest")}>{preview.guest}</button>
          </div>
          <div className="preview-sidebar-actions">
            <button className="text-button" type="button" onClick={() => { setCompleted([]); setQuizSessions({}); setVideoPositions({}); previousPhases.current = {}; finishedTrailingContent.current = {}; setRun((value) => value + 1); }}>{preview.resetRun}</button>
            <PrivacySettingsButton />
          </div>
        </section>
      </aside>
    </div>
  </section>;
}
