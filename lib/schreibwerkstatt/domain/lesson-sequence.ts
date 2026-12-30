import { z } from "zod";
import type { LessonInput } from "./lesson-input";
import type { DraftQuestion } from "./quiz";

export const lessonSequenceSchema = z.array(z.object({ kind: z.enum(["input", "question"]), id: z.uuid() }).strict()).max(200);
export type LessonReference = z.infer<typeof lessonSequenceSchema>[number];
export type LessonEntry = { kind: "input"; id: string; value: LessonInput } | { kind: "question"; id: string; value: DraftQuestion };
type Content = { blocks: LessonInput[]; questions: DraftQuestion[]; sequence?: LessonReference[] };
export const entryKey = (entry: LessonReference) => `${entry.kind}:${entry.id}`;

/** Older lessons keep their original inputs-then-questions order. Missing new entries append. */
export function lessonEntries(lesson: Content): LessonEntry[] {
  const entries: LessonEntry[] = [...lesson.blocks.map((value) => ({ kind: "input" as const, id: value.id, value })), ...lesson.questions.map((value) => ({ kind: "question" as const, id: value.id, value }))];
  const byKey = new Map(entries.map((entry) => [entryKey(entry), entry]));
  const keys = new Set(lesson.sequence?.map(entryKey));
  return [...(lesson.sequence ?? []).flatMap((entry) => { const value = byKey.get(entryKey(entry)); return value ? [value] : []; }), ...entries.filter((entry) => !keys.has(entryKey(entry)))];
}

export function withLessonEntries<T extends Content>(lesson: T, entries: LessonEntry[]): T {
  return { ...lesson, blocks: entries.flatMap((entry) => entry.kind === "input" ? [entry.value] : []), questions: entries.flatMap((entry) => entry.kind === "question" ? [entry.value] : []), sequence: entries.map(({ kind, id }) => ({ kind, id })) };
}

/** Public order contains identities only, never a question's solutions. */
export function lessonSequence(lesson: Content): LessonReference[] {
  return lessonEntries(lesson).map(({ kind, id }) => ({ kind, id }));
}

export function isInterleaved(sequence: LessonReference[]) {
  const firstQuestion = sequence.findIndex((entry) => entry.kind === "question");
  return firstQuestion >= 0 && sequence.slice(firstQuestion + 1).some((entry) => entry.kind === "input");
}

export function hasTrailingInputs(sequence: readonly LessonReference[]): boolean {
  const lastQuestion = sequence.findLastIndex((entry) => entry.kind === "question");
  return lastQuestion >= 0 && sequence.slice(lastQuestion + 1).some((entry) => entry.kind === "input");
}
