"use client";

import { useState, type ReactNode } from "react";
import type { LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import type { LessonReference } from "@/lib/schreibwerkstatt/domain/lesson-sequence";
import type { PreviewQuizSession } from "@/lib/schreibwerkstatt/domain/preview-quiz";
import type { QuizCommand } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LessonInputs } from "./lesson-inputs";
import { OrderedLessonStudy } from "./ordered-lesson-study";
import { LearningQuiz } from "./learning-quiz";

export function PublicLessonPreview({ slug, lessonId, blocks, sequence, glossary, initialQuiz, labels, children }: {
  slug: string; lessonId: string; blocks: LessonInput[]; sequence: LessonReference[];
  glossary: { term: string; definition: string }[]; initialQuiz: PreviewQuizSession;
  labels: Dictionary; children: ReactNode;
}) {
  const ui = labels.platformUi.learningAndPreview;
  const [value, setValue] = useState(initialQuiz);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [contentComplete, setContentComplete] = useState(false);
  const [run, setRun] = useState(0);
  const contentId = `preview-${lessonId}`;
  async function act(command: QuizCommand) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/previews/${slug}/${lessonId}/quiz`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: value.session, command: { ...command, version: 0, publicationVersion: value.session.publicationVersion } }),
      });
      if (!response.ok) throw new Error();
      setValue(await response.json());
      if (command.action === "restart" || command.action === "review") setRun((current) => current + 1);
    } catch { setError(ui.checkAnswerError); }
    finally { setBusy(false); }
  }
  return <div className="study-session public-lesson-preview">
    <p className="muted">{ui.guestPreviewNote}</p>
    <OrderedLessonStudy key={run} blocks={blocks} sequence={sequence.length ? sequence : blocks.map(({ id }) => ({ kind: "input", id }))}
      activeQuestionId={value.quiz?.state.active[0]} complete={!value.quiz || value.quiz.state.phase === "complete" || value.quiz.state.phase === "deferred"}
      answered={value.quiz?.state.phase === "feedback" || (value.quiz?.state.round ?? 1) > 1} contentId={contentId}
      renderBlocks={(current) => <LessonInputs blocks={current} glossary={glossary} labels={labels.player} idPrefix={contentId} />}
      renderQuiz={(hasInformation) => value.quiz && <LearningQuiz quiz={value.quiz} labels={labels.workshop.quiz} learningLabels={{ ...labels.learning.quiz, note: ui.previewQuizNote, complete: labels.workshop.quiz.completeNote }} disabled={busy} grading={false} aiError={error} onAction={act} contentId={contentId} hasInformation={hasInformation} />}
      onContentComplete={setContentComplete} />
    {contentComplete && (!value.quiz || value.quiz.state.phase === "complete" || value.quiz.state.phase === "deferred") && children}
  </div>;
}
