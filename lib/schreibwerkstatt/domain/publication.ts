import { z } from "zod";
import { localDraftSchema, type LocalDraft } from "./local-draft";
import { isQuestionReady } from "./quiz";
import type { PublicCourse } from "./catalog";
import { isLessonInputReady } from "./lesson-input";
import { estimateCourseDuration } from "./course-duration";
import { evaluationFormReady } from "./course-evaluation";
import { hasPublicYouTubeVideos } from "./lesson-access";

export const publicationInfoSchema = z.object({
  status: z.enum(["published", "archived"]), version: z.number().int().positive(),
  slug: z.string().regex(/^kurs-[0-9a-f-]{36}$/), category: z.string().trim().min(1).max(100),
  sourceRevision: z.number().int().positive(), publishedAt: z.string(),
});
export type PublicationInfo = z.infer<typeof publicationInfoSchema>;
export const publicationSchema = publicationInfoSchema.extend({
  creatorId: z.uuid(), courseGroupId: z.uuid(), snapshot: localDraftSchema,
});
export type Publication = z.infer<typeof publicationSchema>;
export type PublicationIssue = { code: "title" | "summary" | "lessons" | "lessonTitle" | "content" | "question" | "glossary" | "preview" | "feedbackForm"; lesson?: number; question?: number };

/** Drafts may be incomplete; published snapshots must be ready throughout. */
export function publicationIssues(draft: LocalDraft): PublicationIssue[] {
  const issues: PublicationIssue[] = [];
  if (!draft.title.trim()) issues.push({ code: "title" });
  if (!draft.summary.trim()) issues.push({ code: "summary" });
  if (!draft.lessons.length) issues.push({ code: "lessons" });
  draft.lessons.forEach((lesson, li) => {
      const location = { lesson: li + 1 };
      if (!lesson.title.trim()) issues.push({ code: "lessonTitle", ...location });
      if ((!lesson.blocks.length && !lesson.questions.length) || lesson.blocks.some((block) => !isLessonInputReady(block))) issues.push({ code: "content", ...location });
      lesson.questions.forEach((question, qi) => { if (!isQuestionReady(question)) issues.push({ code: "question", ...location, question: qi + 1 }); });
  });
  if (draft.glossary.some((term) => !term.term.trim() || !term.definition.trim())) issues.push({ code: "glossary" });
  if ((draft.priceCents ?? 0) > 0 && !draft.lessons.some((lesson) => lesson.isPreview)) issues.push({ code: "preview" });
  if (draft.feedbackForm && !evaluationFormReady(draft.feedbackForm)) issues.push({ code: "feedbackForm" });
  return issues;
}

/** Explicit public projection: never spread a private draft into public props. */
export function publishedCourse(id: string, publication: Publication, videoDurations?: ReadonlyMap<string, number>): PublicCourse {
  const draft = publication.snapshot;
  return {
    id, slug: publication.slug, creatorId: publication.creatorId, title: draft.title.trim(),
    summary: draft.summary.trim(), description: draft.description?.trim() || draft.summary.trim(), category: publication.category,
    language: draft.language,
    targetAudience: draft.targetAudience?.trim(), prerequisites: draft.prerequisites?.trim(),
    priceCents: draft.priceCents ?? 0, level: "all", learningAvailable: true, artwork: "grid", artworkLabel: draft.title.trim(), outcomes: (draft.outcomes ?? []).map(value => value.trim()).filter(Boolean),
    ...(draft.coverMediaId ? { coverMediaId: draft.coverMediaId } : {}),
    ...(draft.coverMediaId && draft.coverCrop ? { coverCrop: draft.coverCrop } : {}),
    estimatedDuration: estimateCourseDuration(draft.lessons, videoDurations),
    lessons: draft.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title.trim(), isPreview: lesson.isPreview, hasFreeVideos: hasPublicYouTubeVideos(lesson) })),
  };
}
