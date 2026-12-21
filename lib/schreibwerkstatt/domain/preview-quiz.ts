import { z } from "zod";
import { applyQuizAction, learningQuizDto, learningQuizState, QuizAnswerError, previewActionSchema, storedLearningQuizSchema, type QuizCommand, type StoredLearningQuiz } from "./learning-quiz";
import type { DraftQuestion } from "./quiz";

export const previewQuizRequestSchema = z.object({ session: storedLearningQuizSchema, command: previewActionSchema }).strict();

/** Preview progress belongs only to this browser visit; no account records are written. */
export function previewQuizSession(questions: DraftQuestion[], publicationVersion: number, saved?: StoredLearningQuiz, command?: QuizCommand) {
  if (saved && saved.publicationVersion !== publicationVersion) throw new QuizAnswerError();
  const session = learningQuizState(questions, publicationVersion, saved);
  const ids = new Set(questions.map(({ id }) => id));
  if ([...session.state.active, ...session.state.repeat, ...session.state.passed, ...session.state.mistakes, ...(session.state.deferred ?? []), ...(session.state.skipped ?? []), ...Object.keys(session.problems ?? {}), ...Object.keys(session.answers), ...Object.keys(session.mastery), ...(session.selection ?? [])].some((id) => !ids.has(id))) throw new QuizAnswerError();
  const next = command ? applyQuizAction(questions, session, command, true) : session;
  return { session: next, quiz: learningQuizDto(questions, next) };
}

export type PreviewQuizSession = ReturnType<typeof previewQuizSession>;
