import { z } from "zod";
import { advanceQuiz, skipQuiz, resumeDeferredQuiz, clozeParts, isClozeAttemptValid, matchRightKey, questionFeedbackParts, gradeAnswer, shuffled, startQuiz, submitQuiz, type DraftQuestion, type QuestionFeedbackParts, type QuestionMedia } from "./quiz";
import { aiAssessmentSchema, type AiAssessment } from "./ai-grading";
import { masterySchema, recordPractice, reviewSummary } from "./review";
import { correctionParts, extendedSolution, isExtendedAnswer, isExtendedQuestion, type HotspotArea } from "./question-formats";
import { questionProblemSchema } from "./question-problem";

const pointAnswerSchema = z.object({ x: z.number().finite().min(0).max(100), y: z.number().finite().min(0).max(100) }).strict();
const answerSchema = z.union([z.string().max(8000), z.array(z.string().max(1000)).max(100), z.array(pointAnswerSchema).min(1).max(9), z.record(z.uuid(), pointAnswerSchema).refine((value) => Object.keys(value).length <= 9), z.record(z.uuid(), z.string().max(8000)).refine((value) => Object.keys(value).length <= 20), z.record(z.uuid(), z.array(z.uuid()).max(9)).refine(value => Object.keys(value).length <= 20)]);
export type LearningAnswer = z.infer<typeof answerSchema>;
const revision = { version: z.number().int().nonnegative(), publicationVersion: z.number().int().positive() };
export const previewActionSchema = z.discriminatedUnion("action", [
  z.object({ ...revision, action: z.literal("answer"), questionId: z.uuid(), answer: answerSchema }).strict(),
  z.object({ ...revision, action: z.literal("selfAssess"), questionId: z.uuid(), correct: z.boolean() }).strict(),
  z.object({ ...revision, action: z.literal("aiGrade"), questionId: z.uuid() }).strict(),
  z.object({ ...revision, action: z.literal("next") }).strict(),
  z.object({ ...revision, action: z.literal("skip"), questionId: z.uuid(), ...questionProblemSchema.shape }).strict(),
  z.object({ ...revision, action: z.literal("resumeDeferred") }).strict(),
  z.object({ ...revision, action: z.literal("restart") }).strict(),
  z.object({ ...revision, action: z.literal("review"), scope: z.enum(["weak", "due"]) }).strict(),
]);
export const quizActionSchema = previewActionSchema.refine(command => command.action !== "selfAssess");
export type QuizAction = z.infer<typeof quizActionSchema>;
type AnyQuizAction = z.infer<typeof previewActionSchema>;
export type QuizCommand = AnyQuizAction extends infer Action ? Action extends AnyQuizAction ? Omit<Action, "version" | "publicationVersion"> : never : never;

export const storedLearningQuizSchema = z.object({
  publicationVersion: z.number().int().positive(),
  mastery: z.record(z.uuid(), masterySchema).default({}),
  selection: z.array(z.uuid()).optional(),
  problems: z.record(z.uuid(), questionProblemSchema).optional(),
  state: z.object({
    active: z.array(z.uuid()), repeat: z.array(z.uuid()), passed: z.array(z.uuid()), mistakes: z.array(z.uuid()), deferred: z.array(z.uuid()).optional(), skipped: z.array(z.uuid()).optional(),
    phase: z.enum(["answer", "feedback", "complete", "deferred"]), result: z.enum(["correct", "incorrect"]).nullable(), round: z.number().int().positive(),
  }),
  answers: z.record(z.uuid(), z.object({ answer: answerSchema, grade: z.enum(["correct", "incorrect", "ungraded"]), attempts: z.number().int().nonnegative(), round: z.number().int().positive(), assessment: aiAssessmentSchema.optional(), evaluatedBy: z.enum(["automatic", "self", "ai"]).optional() })),
});
export type StoredLearningQuiz = z.infer<typeof storedLearningQuizSchema>;
type Item = { id: string; text: string };
export type LearningMediaItem = { id: string; text: string; media?: QuestionMedia };
type QuestionBase = { id: string; prompt: string; hint?: string; media?: QuestionMedia };
export type LearningQuestion = QuestionBase & (
  { type: "singleChoice" | "multipleChoice"; options: LearningMediaItem[] } |
  { type: "match"; left: LearningMediaItem[]; right: LearningMediaItem[] } |
  { type: "sort"; items: Item[] } |
  { type: "cloze"; segments: string[]; words: string[]; inputMode?: "bank" | "text"; items?: { id: string; prompt: string; segments: string[]; words: string[] }[] } |
  { type: "freeText"; subQuestions?: { id: string; prompt: string }[] }
  | { type: "numeric"; unitRequired: boolean }
  | { type: "errorCorrection"; segments: string[]; tokens: string[]; requireCorrection: boolean; errorCount?: number }
  | { type: "categorize"; categories: Item[]; items: Item[] }
  | { type: "imageLabel"; markers: { id: string; x: number; y: number }[]; labels: string[] }
  | { type: "shortAnswer" }
  | { type: "trueFalse"; statements: Item[] }
  | { type: "imageHotspot"; prompts: { id: string; prompt: string }[] }
);
export type LearningQuiz = {
  items: LearningQuestion[]; state: StoredLearningQuiz["state"]; answers: StoredLearningQuiz["answers"];
  feedback: { explanation: string; sampleAnswer?: string; criteria?: string; subQuestions?: { id: string; prompt: string; sampleAnswer: string; criteria: string }[]; solution?: string; parts?: QuestionFeedbackParts; hotspotAreas?: HotspotArea[] } | null;
  retryHelp: { attempt: number; previousAnswer: string; previousAnswers?: Record<string, string>; subQuestions?: { id: string; prompt: string; sampleAnswer?: string; criteria: string }[]; assessment?: AiAssessment; criteria: string; sampleAnswer?: string; explanation?: string } | null;
  reset: boolean;
  aiAvailable: boolean;
  review: ReturnType<typeof reviewSummary>;
};

export function learningQuizState(questions: DraftQuestion[], publicationVersion: number, saved?: StoredLearningQuiz): StoredLearningQuiz {
  return saved?.publicationVersion === publicationVersion ? saved : { publicationVersion, state: startQuiz(questions.map((question) => question.id)), answers: {}, mastery: {} };
}

export function extendedLearningQuestion(question: DraftQuestion): Extract<LearningQuestion, { type: "numeric" | "errorCorrection" | "categorize" | "imageLabel" | "shortAnswer" | "trueFalse" | "imageHotspot" }> | null {
  const hint = question.hint?.trim();
  const base = { id: question.id, prompt: question.prompt, ...(hint ? { hint } : {}), ...(question.media ? { media: question.media } : {}) };
  switch (question.type) {
    case "numeric": return { ...base, type: "numeric", unitRequired: Boolean(question.unit) };
    case "errorCorrection": {
      const { segments, tokens, errors } = correctionParts(question.text);
      return { ...base, type: "errorCorrection", segments, tokens: tokens.map(token => token.text), requireCorrection: question.requireCorrection !== false, ...(question.showErrorCount ? { errorCount: errors } : {}) };
    }
    case "categorize": return { ...base, type: "categorize", categories: shuffled(question.categories), items: shuffled(question.items.map(({ id, text }) => ({ id, text }))) };
    case "imageLabel": return { ...base, type: "imageLabel", markers: question.markers.map(({ id, x, y }) => ({ id, x, y })), labels: shuffled(question.markers.map(marker => marker.label)) };
    case "shortAnswer": return { ...base, type: "shortAnswer" };
    case "trueFalse": return { ...base, type: "trueFalse", statements: shuffled(question.statements.map(({ id, text }) => ({ id, text }))) };
    case "imageHotspot": return { ...base, type: "imageHotspot", prompts: question.areas.map(({ id, prompt }) => ({ id, prompt })) };
    default: return null;
  }
}

/** Answer keys stay private; free-text retries progressively reveal guidance, then the solution. */
export function learningQuizDto(questions: DraftQuestion[], value: StoredLearningQuiz, reset = false, aiAvailable = false): LearningQuiz | null {
  if (!questions.length) return null;
  const current = questions.find((question) => question.id === value.state.active[0]);
  const previous = current ? value.answers[current.id] : undefined;
  const comparison = !aiAvailable && current?.type === "freeText" && previous?.round === value.state.round;
  const retryHelp = current?.type === "freeText" && value.state.phase === "answer" && previous && previous.round < value.state.round && previous.grade === "incorrect" && previous.attempts > 0
    ? current.subQuestions?.length && previous.answer && typeof previous.answer === "object" && !Array.isArray(previous.answer)
      ? {
          attempt: previous.attempts + 1,
          previousAnswer: "",
          previousAnswers: previous.answer as Record<string, string>,
          subQuestions: current.subQuestions.map((sub) => ({
            id: sub.id,
            prompt: sub.prompt,
            criteria: sub.criteria,
            ...(previous.attempts >= 2 ? { sampleAnswer: sub.sampleAnswer } : {}),
          })),
          assessment: previous.assessment,
          criteria: current.criteria,
          ...(previous.attempts >= 2 && current.explanation.trim() ? { explanation: current.explanation } : {}),
        }
      : typeof previous.answer === "string"
        ? {
            attempt: previous.attempts + 1, previousAnswer: previous.answer, assessment: previous.assessment, criteria: current.criteria,
            ...(previous.attempts >= 2 ? { sampleAnswer: current.sampleAnswer, ...(current.explanation.trim() ? { explanation: current.explanation } : {}) } : {}),
          }
        : null
    : null;
  return {
    items: questions.filter((question) => !value.selection || value.selection.includes(question.id)).map((question): LearningQuestion => {
      const hint = question.hint?.trim();
      const base = { id: question.id, prompt: question.prompt, ...(hint ? { hint } : {}), ...(question.media ? { media: question.media } : {}) };
      switch (question.type) {
        case "singleChoice": case "multipleChoice": return { ...base, type: question.type, options: question.shuffleOptions ? shuffled(question.options) : question.options };
        case "match": return {
          ...base, type: "match",
          left: shuffled(question.pairs.map((pair) => ({ id: pair.id, text: pair.left, ...(pair.leftMedia ? { media: pair.leftMedia } : {}) }))),
          right: shuffled(question.pairs.map((pair) => ({ id: matchRightKey(pair), text: pair.right, ...(pair.rightMedia ? { media: pair.rightMedia } : {}) }))),
        };
        case "sort": return { ...base, type: "sort", items: shuffled(question.items) };
        case "cloze": {
          if (question.items?.length) {
            const items = question.items.map((entry) => {
              const { segments, words } = clozeParts(entry.text);
              return {
                id: entry.id,
                prompt: entry.prompt,
                segments,
                words: question.inputMode === "text" ? [] : shuffled([...words, ...(entry.distractors ?? [])]),
              };
            });
            return { ...base, type: "cloze", segments: [], words: [], ...(question.inputMode === "text" ? { inputMode: "text" as const } : {}), items };
          }
          const { segments, words } = clozeParts(question.text);
          return question.inputMode === "text"
            ? { ...base, type: "cloze", segments, words: [], inputMode: "text" }
            : { ...base, type: "cloze", segments, words: shuffled([...words, ...(question.distractors ?? [])]) };
        }
        case "freeText": return question.subQuestions?.length
          ? { ...base, type: "freeText", subQuestions: question.subQuestions.map(({ id, prompt }) => ({ id, prompt })) }
          : { ...base, type: "freeText" };
        case "numeric": case "errorCorrection": case "categorize": case "imageLabel": case "shortAnswer": case "trueFalse": case "imageHotspot": return extendedLearningQuestion(question)!;
      }
    }),
    state: value.state, answers: value.answers, reset, aiAvailable, retryHelp, review: reviewSummary(questions.map((question) => question.id), value.mastery),
    feedback: current && (value.state.phase === "feedback" || comparison) ? (() => {
      const parts = value.state.phase === "feedback" && previous ? questionFeedbackParts(current, previous.answer) : null;
      return {
        explanation: value.state.phase === "feedback" ? current.explanation : "",
        ...(value.state.phase === "feedback" && isExtendedQuestion(current) ? { solution: extendedSolution(current) } : {}),
        ...(value.state.phase === "feedback" && current.type === "imageHotspot" ? { hotspotAreas: current.areas } : {}),
        ...(parts ? { parts } : {}),
        ...(comparison && current.type === "freeText" ? {
          sampleAnswer: current.sampleAnswer,
          criteria: current.criteria,
          ...(current.subQuestions?.length ? { subQuestions: current.subQuestions.map(({ id, prompt, sampleAnswer, criteria }) => ({ id, prompt, sampleAnswer, criteria })) } : {}),
        } : {}),
      };
    })() : null,
  };
}

export class QuizAnswerError extends Error {}

export function applyAiAssessment(value: StoredLearningQuiz, questionId: string, assessment: AiAssessment): StoredLearningQuiz {
  const previous = value.answers[questionId];
  if (value.state.active[0] !== questionId || value.state.phase !== "answer" || previous?.round !== value.state.round || previous.grade !== "ungraded") throw new QuizAnswerError();
  const checked = aiAssessmentSchema.parse(assessment);
  const graded = checked.verdict !== "uncertain";
  return { ...value, state: graded ? submitQuiz(value.state, checked.verdict === "correct") : value.state,
    mastery: graded ? { ...value.mastery, [questionId]: { ...recordPractice(value.mastery[questionId], checked.verdict === "correct"), aiVerified: checked.verdict === "correct" } } : value.mastery,
    answers: { ...value.answers, [questionId]: { ...previous, assessment: checked, evaluatedBy: "ai", grade: graded ? checked.verdict as "correct" | "incorrect" : "ungraded", attempts: previous.attempts + (graded ? 1 : 0) } } };
}

export function applyQuizAction(questions: DraftQuestion[], value: StoredLearningQuiz, action: QuizCommand, preview = false): StoredLearningQuiz {
  if (action.action === "restart") return { ...learningQuizState(questions, value.publicationVersion), mastery: value.mastery };
  if (action.action === "resumeDeferred") {
    if (value.state.phase !== "deferred") throw new QuizAnswerError();
    return { ...value, state: resumeDeferredQuiz(value.state) };
  }
  if (action.action === "review") {
    if (value.state.phase !== "complete") throw new QuizAnswerError();
    const summary = reviewSummary(questions.map((question) => question.id), value.mastery);
    const ids = action.scope === "weak" ? summary.weakIds : summary.dueIds;
    if (!ids.length) throw new QuizAnswerError();
    return { ...learningQuizState(questions, value.publicationVersion), mastery: value.mastery, selection: ids, state: startQuiz(ids) };
  }
  if (action.action === "next") {
    if (value.state.phase !== "feedback") throw new QuizAnswerError();
    return { ...value, state: advanceQuiz(value.state) };
  }
  const question = questions.find((question) => question.id === value.state.active[0]);
  if (!question || question.id !== action.questionId || value.state.phase !== "answer") throw new QuizAnswerError();
  const previous = value.answers[question.id];
  if (action.action === "skip") {
    const problem = questionProblemSchema.safeParse(action);
    if (!problem.success) throw new QuizAnswerError();
    return { ...value, state: skipQuiz(value.state), problems: { ...value.problems, [question.id]: problem.data } };
  }
  // AI output may only be applied by the server after a validated provider response.
  if (action.action === "aiGrade") throw new QuizAnswerError();
  if (action.action === "selfAssess") {
    if (!preview || question.type !== "freeText" || previous?.round !== value.state.round || previous.grade !== "ungraded") throw new QuizAnswerError();
    return { ...value, state: submitQuiz(value.state, action.correct), mastery: { ...value.mastery, [question.id]: recordPractice(value.mastery[question.id], action.correct) }, answers: { ...value.answers, [question.id]: { ...previous, evaluatedBy: "self", grade: action.correct ? "correct" : "incorrect", attempts: previous.attempts + 1 } } };
  }
  let grade: "correct" | "incorrect" | "ungraded";
  const answer = action.answer;
  if (question.type === "freeText") {
    if (previous?.round === value.state.round && previous.grade === "ungraded" && previous.assessment?.verdict !== "uncertain") throw new QuizAnswerError();
    if (question.subQuestions?.length) {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) throw new QuizAnswerError();
      const map = answer as Record<string, unknown>;
      const expectedIds = question.subQuestions.map((sub) => sub.id);
      if (Object.keys(map).length !== expectedIds.length || !expectedIds.every((id) => Object.hasOwn(map, id) && typeof map[id] === "string" && map[id].trim().length > 0 && map[id].length <= 8000)) {
        throw new QuizAnswerError();
      }
    } else {
      if (typeof answer !== "string" || !answer.trim()) throw new QuizAnswerError();
    }
    grade = "ungraded";
  } else if (isExtendedQuestion(question)) {
    if (!isExtendedAnswer(question, answer)) throw new QuizAnswerError();
    grade = gradeAnswer(question, answer);
  } else if (question.type === "cloze") {
    if (!isClozeAttemptValid(question, answer)) throw new QuizAnswerError();
    grade = gradeAnswer(question, answer);
  } else if (question.type === "match") {
    const rightKeys = new Set(question.pairs.map(matchRightKey));
    if (!answer || typeof answer !== "object" || Array.isArray(answer) || Object.keys(answer).length !== question.pairs.length || !question.pairs.every((pair) => Object.hasOwn(answer, pair.id)) || Object.values(answer).some((key) => typeof key !== "string" || !rightKeys.has(key)) || new Set(Object.values(answer)).size !== question.pairs.length) throw new QuizAnswerError();
    grade = question.pairs.every((pair) => answer[pair.id] === matchRightKey(pair)) ? "correct" : "incorrect";
  } else {
    const items = question.type === "sort" ? question.items : question.options;
    if (!Array.isArray(answer) || !answer.length || !answer.every((id): id is string => typeof id === "string") || new Set(answer).size !== answer.length || answer.some((id) => !items.some((item) => item.id === id)) || (question.type === "singleChoice" && answer.length !== 1) || (question.type === "sort" && answer.length !== items.length)) throw new QuizAnswerError();
    grade = gradeAnswer(question, answer);
  }
  return { ...value, state: grade === "ungraded" ? value.state : submitQuiz(value.state, grade === "correct"), mastery: grade === "ungraded" ? value.mastery : { ...value.mastery, [question.id]: recordPractice(value.mastery[question.id], grade === "correct") }, answers: { ...value.answers, [question.id]: { answer, grade, ...(grade === "ungraded" ? {} : { evaluatedBy: "automatic" as const }), round: value.state.round, attempts: (previous?.attempts ?? 0) + (grade === "ungraded" ? 0 : 1) } } };
}
