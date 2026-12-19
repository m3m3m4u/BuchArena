import { z } from "zod";
import type { LessonInput } from "./lesson-input";
import type { LearningQuiz } from "./learning-quiz";
import type { LessonReference } from "./lesson-sequence";

export const progressUpdateSchema = z.object({
  version: z.number().int().nonnegative(), publicationVersion: z.number().int().positive(),
  completed: z.boolean().optional(),
  videoPositions: z.record(z.uuid(), z.number().finite().min(0).max(604800)).optional(),
}).strict().refine((value) => value.completed !== undefined || (value.videoPositions && Object.keys(value.videoPositions).length > 0 && Object.keys(value.videoPositions).length <= 100));
export type ProgressUpdate = z.infer<typeof progressUpdateSchema>;
export type LearningProgress = { version: number; completed: boolean; videoPositions: Record<string, number> };
export type LearningSummary = {
  id: string; slug: string; title: string; totalLessons: number; completedLessonIds: string[];
  nextLessonId: string | null; percent: number;
  weakCount?: number; reviewDueCount?: number; reviewLessonId?: string | null; nextReviewAt?: string | null;
};
export type LearningCourse = LearningSummary & {
  publicationVersion: number;
  lessons: { id: string; title: string }[];
};
export type LearningLesson = {
  course: LearningCourse;
  lesson: { id: string; title: string; blocks: LessonInput[]; hasQuestions: boolean; sequence?: LessonReference[] };
  glossary: { term: string; definition: string }[];
  progress: LearningProgress;
  quiz: LearningQuiz | null;
};

export function progressSummary(lessonIds: string[], completedIds: string[], lastLessonId?: string | null) {
  const completedLessonIds = [...new Set(completedIds)].filter((id) => lessonIds.includes(id));
  const nextLessonId = lastLessonId && lessonIds.includes(lastLessonId) && !completedLessonIds.includes(lastLessonId)
    ? lastLessonId : lessonIds.find((id) => !completedLessonIds.includes(id)) ?? lessonIds[0] ?? null;
  return { totalLessons: lessonIds.length, completedLessonIds, nextLessonId, percent: lessonIds.length ? completedLessonIds.length === lessonIds.length ? 100 : Math.min(99, Math.round(completedLessonIds.length / lessonIds.length * 100)) : 0 };
}

export function safeLearningReturn(value: unknown): string {
  if (value === "/schreibwerkstatt/werkstatt") return value;
  return typeof value === "string" && /^\/(?:kurse|lernen)\/[a-zA-Z0-9-]+(?:\/[a-f0-9-]{36})?$/.test(value) ? value : "/schreibwerkstatt/konto";
}
