import { z } from "zod";
import { richTextDocumentSchema, textToDocument, emptyDocument } from "./rich-text";
import { draftQuestionSchema } from "./quiz";
import { lessonInputSchema } from "./lesson-input";
import { DRAFT_MAX_BYTES, jsonBytes } from "./draft-limits";
import { entryKey, lessonEntries, lessonSequenceSchema } from "./lesson-sequence";
import { coverCropSchema } from "./course-cover";
import { evaluationFormSchema } from "./course-evaluation";
import { randomId } from "../random-id";
import { defaultLocale, supportedLocales } from "../i18n/config";

export const courseLanguageSchema = z.enum(supportedLocales).default(defaultLocale);
const id = z.uuid();
const title = z.string().max(200);
const legacyLesson = z.object({ id, title, content: z.string().max(100000), isPreview: z.boolean() });
const legacyDraftSchema = z.object({
  version: z.literal(1), language: courseLanguageSchema, title, summary: z.string().max(500),
  chapters: z.array(z.object({ id, title, lessons: z.array(legacyLesson).max(100) })).max(40),
});
const questions = z.array(draftQuestionSchema).max(100).default([]);
const glossary = z.array(z.object({ id, term: z.string().max(120), definition: z.string().max(4000) })).max(200);

function migrateTrueFalseQuestion(entry: unknown): unknown {
  if (!entry || typeof entry !== "object") return entry;
  const candidate = entry as { type?: unknown; statements?: unknown; prompt?: unknown; answer?: unknown };
  if (candidate.type !== "trueFalse" || Array.isArray(candidate.statements)) return entry;
  const rest = { ...(entry as Record<string, unknown>) };
  delete rest.answer;
  return {
    ...rest,
    statements: [
      { id: randomId(), text: typeof candidate.prompt === "string" ? candidate.prompt : "", answer: typeof candidate.answer === "boolean" ? candidate.answer : null },
      { id: randomId(), text: "", answer: null },
    ],
  };
}

function stripRemovedQuestions(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const lessonValue = raw as { questions?: unknown; sequence?: unknown };
  if (!Array.isArray(lessonValue.questions)) return raw;
  const removedIds = new Set<string>();
  let changed = false;
  const keptQuestions = lessonValue.questions.flatMap((entry) => {
    if (entry && typeof entry === "object" && (entry as { type?: unknown }).type === "scenario") {
      const entryId = (entry as { id?: unknown }).id;
      if (typeof entryId === "string") removedIds.add(entryId);
      changed = true;
      return [];
    }
    const migrated = migrateTrueFalseQuestion(entry);
    if (migrated !== entry) changed = true;
    return [migrated];
  });
  if (!changed) return raw;
  const next: Record<string, unknown> = { ...lessonValue, questions: keptQuestions };
  if (Array.isArray(lessonValue.sequence) && removedIds.size > 0) {
    next.sequence = lessonValue.sequence.filter(
      (step) => !(step && typeof step === "object" && (step as { kind?: unknown }).kind === "question" && typeof (step as { id?: unknown }).id === "string" && removedIds.has((step as { id: string }).id)),
    );
  }
  return next;
}

const formattedLesson = z.preprocess(
  stripRemovedQuestions,
  z.object({ id, title, document: richTextDocumentSchema, isPreview: z.boolean(), questions }),
);
const formattedDraftSchema = z.object({
  version: z.union([z.literal(2), z.literal(3)]), language: courseLanguageSchema, title, summary: z.string().max(500),
  chapters: z.array(z.object({ id, title, lessons: z.array(formattedLesson).max(100) })).max(40),
  glossary,
});
const lesson = z.preprocess(
  stripRemovedQuestions,
  z.object({ id, title, blocks: z.array(lessonInputSchema).max(100), isPreview: z.boolean(), questions, sequence: lessonSequenceSchema.optional() }).superRefine((value, context) => {
    if (!value.sequence) return;
    const keys = value.sequence.map(entryKey);
    const existing = new Set([...value.blocks.map((block) => `input:${block.id}`), ...value.questions.map((question) => `question:${question.id}`)]);
    if (new Set(keys).size !== keys.length || keys.some((key) => !existing.has(key))) context.addIssue({ code: "custom", message: "invalid_lesson_sequence" });
  }),
);
function normalizeLesson(value: z.infer<typeof lesson>): z.infer<typeof lesson> {
  if (!value.sequence) return value;
  const entries = lessonEntries(value);
  return { ...value, blocks: entries.flatMap((entry) => entry.kind === "input" ? [entry.value] : []), questions: entries.flatMap((entry) => entry.kind === "question" ? [entry.value] : []) };
}

const chapterDraftSchema = z.object({
  version: z.literal(4), language: courseLanguageSchema, title, summary: z.string().max(500),
  coverMediaId: z.uuid().optional(),
  coverCrop: coverCropSchema.optional(),
  priceCents: z.number().int().min(0).max(10_000_000).optional(),
  description: z.string().max(20000).optional(),
  targetAudience: z.string().max(5000).optional(),
  prerequisites: z.string().max(5000).optional(),
  outcomes: z.array(z.string().max(500)).max(20).optional(),
  feedbackForm: evaluationFormSchema.optional(),
  chapters: z.array(z.object({ id, title, lessons: z.array(lesson).max(100) })).max(40),
  glossary,
});

const currentDraftSchema = chapterDraftSchema.omit({ chapters: true }).extend({
  version: z.literal(5), lessons: z.array(lesson).max(4000),
}).strict();

// Normalize local imports, saved account drafts and published snapshots alike.
// Legacy text blocks keep the lesson UUID as a stable ID in the block namespace.
export const localDraftSchema = z.union([currentDraftSchema, chapterDraftSchema, formattedDraftSchema, legacyDraftSchema]).transform((draft): z.infer<typeof currentDraftSchema> => {
  if (draft.version === 5) return { ...draft, lessons: draft.lessons.map(normalizeLesson) };
  const { chapters, ...course } = draft;
  return {
    ...course, version: 5 as const, glossary: "glossary" in draft ? draft.glossary : [],
    lessons: chapters.flatMap((chapter) => chapter.lessons.map((lesson) => "blocks" in lesson ? lesson : ({
        id: lesson.id, title: lesson.title, isPreview: lesson.isPreview,
        questions: "questions" in lesson ? lesson.questions : [],
        blocks: [{ id: lesson.id, type: "richText" as const, title: "", document: "document" in lesson ? lesson.document : textToDocument(lesson.content) }],
      }))).map(normalizeLesson),
  };
}).superRefine((draft, context) => {
  if (jsonBytes(draft) > DRAFT_MAX_BYTES) context.addIssue({ code: "custom", message: "draft_too_large" });
  const ids = [...draft.lessons.flatMap((lesson) => [lesson.id, ...lesson.questions.map((question) => question.id)]), ...draft.glossary.map((term) => term.id)];
  if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "duplicate_draft_ids" });
  const blockIds = draft.lessons.flatMap((lesson) => lesson.blocks.map((block) => block.id));
  if (new Set(blockIds).size !== blockIds.length) context.addIssue({ code: "custom", message: "duplicate_block_ids" });
});
export type LocalDraft = z.infer<typeof localDraftSchema>;
export type DraftLesson = LocalDraft["lessons"][number];
export const emptyDraft: LocalDraft = { version: 5, language: "de", title: "", summary: "", lessons: [], glossary: [] };
export { emptyDocument };

export function parseLocalDraft(value: string): LocalDraft | null {
  try {
    const result = localDraftSchema.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch { return null; }
}

export function moveItem<T extends { id: string }>(items: T[], id: string, direction: -1 | 1): T[] {
  const from = items.findIndex((item) => item.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const reordered = [...items];
  [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
  return reordered;
}

