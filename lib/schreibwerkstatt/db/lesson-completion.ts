import { createHash } from "node:crypto";
import type { DraftLesson } from "../domain/local-draft";
import type { LessonProgress } from "../domain/schemas";
import { hasTrailingInputs, isInterleaved, lessonSequence } from "../domain/lesson-sequence";
export function lessonContentHash(lesson: DraftLesson): string {
  const sequence = lessonSequence(lesson);
  // Single-category solutions keep their historical hash after schema migration.
  const questions = lesson.questions.map(question => question.type === "categorize" ? {
    ...question, items: question.items.map(({ categoryIds, ...item }) => categoryIds.length <= 1
      ? { ...item, categoryId: categoryIds[0] ?? null }
      : { ...item, categoryIds: [...categoryIds].sort() }),
  } : question);
  return createHash("sha256").update(JSON.stringify({ title: lesson.title, blocks: lesson.blocks, questions, ...(isInterleaved(sequence) ? { sequence } : {}) })).digest("hex");
}
export function isLessonCompleted(progress: Pick<LessonProgress, "completed" | "completedContentHash"> | undefined | null, lesson: DraftLesson): boolean {
  return Boolean(progress?.completed && progress.completedContentHash === lessonContentHash(lesson));
}
export function shouldAutoCompleteAfterQuiz(
  previousPhase: string | undefined,
  nextPhase: string,
  lesson: Pick<DraftLesson, "blocks" | "questions" | "sequence">,
): boolean {
  return previousPhase !== "complete" && nextPhase === "complete" && !hasTrailingInputs(lessonSequence(lesson));
}
