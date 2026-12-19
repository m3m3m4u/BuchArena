import { z } from "zod";
import { defaultLocale, type SupportedLocale } from "../i18n/config";
import { getDictionary } from "../i18n/dictionary";

export const agreementOptions = [
  { value: 1, label: "Trifft nicht zu" }, { value: 2, label: "Trifft eher nicht zu" },
  { value: 3, label: "Trifft eher zu" }, { value: 4, label: "Trifft zu" },
] as const;
export const evaluationQuestionSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9-]{1,80}$/), type: z.enum(["scale", "text"]),
  label: z.string().max(500), required: z.boolean(),
}).strict();
export const evaluationFormSchema = z.object({
  enabled: z.boolean(), title: z.string().max(120), description: z.string().max(1000),
  questions: z.array(evaluationQuestionSchema).max(20),
}).strict().refine(form => new Set(form.questions.map(question => question.id)).size === form.questions.length, "duplicate_evaluation_questions");
export type EvaluationForm = z.infer<typeof evaluationFormSchema>;

export function defaultEvaluationForm(locale: SupportedLocale = defaultLocale): EvaluationForm {
  const t = getDictionary(locale).platformUi.defaultEvaluation;
  return {
    enabled: true,
    title: t.title,
    description: t.description,
    questions: [
      { id: "goals", type: "scale", label: t.questions.goals, required: false },
      { id: "clarity", type: "scale", label: t.questions.clarity, required: false },
      { id: "structure", type: "scale", label: t.questions.structure, required: false },
      { id: "exercises", type: "scale", label: t.questions.exercises, required: false },
      { id: "application", type: "scale", label: t.questions.application, required: false },
      { id: "liked", type: "text", label: t.questions.liked, required: false },
      { id: "improve", type: "text", label: t.questions.improve, required: false },
      { id: "remaining", type: "text", label: t.questions.remaining, required: false },
    ],
  };
}
export function evaluationFormReady(form: EvaluationForm) {
  return !form.enabled || Boolean(form.title.trim() && form.questions.length && form.questions.every(question => question.label.trim()));
}
export const evaluationAnswerSchema = z.object({ questionId: evaluationQuestionSchema.shape.id, value: z.union([z.number().int().min(1).max(4), z.string().trim().max(4000)]) }).strict();
export const evaluationInputSchema = z.object({
  version: z.number().int().nonnegative(), formId: z.string().regex(/^[a-f0-9]{64}$/),
  answers: z.array(evaluationAnswerSchema).max(20),
}).strict();
export type EvaluationAnswer = z.infer<typeof evaluationAnswerSchema>;
export type EvaluationInput = z.infer<typeof evaluationInputSchema>;
export function validEvaluationAnswers(form: EvaluationForm, answers: EvaluationAnswer[]) {
  if (new Set(answers.map(answer => answer.questionId)).size !== answers.length) return false;
  if (answers.some(answer => {
    const question = form.questions.find(question => question.id === answer.questionId);
    return !question || (question.type === "scale" ? typeof answer.value !== "number" : typeof answer.value !== "string");
  })) return false;
  // Older published forms can still carry required flags; all answers are voluntary.
  return true;
}
export const courseEvaluationSchema = z.object({
  _id: z.uuid(), courseId: z.uuid(), userId: z.uuid(), creatorId: z.uuid(),
  publicationVersion: z.number().int().positive(), formId: evaluationInputSchema.shape.formId,
  form: evaluationFormSchema, answers: z.array(evaluationAnswerSchema).max(20),
  version: z.number().int().positive(), createdAt: z.date(), updatedAt: z.date(),
});
export type CourseEvaluation = z.infer<typeof courseEvaluationSchema>;
export type EvaluationResponse = { id: string; version: number; answers: EvaluationAnswer[]; updatedAt: string };
export type EvaluationStatus = { eligible: boolean; form: EvaluationForm; formId: string; response: EvaluationResponse | null };
export type AuthorEvaluationRow = EvaluationResponse & { name: string; courseTitle: string; form: EvaluationForm; publicationVersion: number; createdAt: string };
export class EvaluationError extends Error {
  status: 400 | 403 | 404 | 409;
  constructor(status: 400 | 403 | 404 | 409, message: string) { super(message); this.status = status; }
}
