import { randomId } from "../random-id";
import { z } from "zod";
import { isBuiltinExampleAssetUrl } from "./lesson-input";
import { correctionParts, numericFields, numericRangeFields, correctionFields, categoryFields, imageLabelFields, shortAnswerFields, trueFalseFields, imageHotspotFields, pointInHotspot, isExtendedQuestion, extendedQuestionIssues, gradeExtendedAnswer } from "./question-formats";

export const questionTypes = ["singleChoice", "multipleChoice", "match", "sort", "cloze", "shortAnswer", "trueFalse", "freeText", "numeric", "errorCorrection", "categorize", "imageLabel", "imageHotspot"] as const;
export const maxClozeGaps = 20;

const normalizeText = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");

/** Only authors see the marked text. Learners receive segments and a shuffled word bank. */
export function clozeSolutions(text: string): { segments: string[]; solutions: string[][] } {
  const segments: string[] = [], solutions: string[][] = [];
  let end = 0;
  for (const match of text.matchAll(/\[\[([^\[\]]*)\]\]/g)) {
    segments.push(text.slice(end, match.index));
    solutions.push(match[1].split("|").map((part) => part.trim()));
    end = match.index + match[0].length;
  }
  segments.push(text.slice(end));
  return { segments, solutions };
}

export function clozeParts(text: string): { segments: string[]; words: string[] } {
  const { segments, solutions } = clozeSolutions(text);
  return { segments, words: solutions.map((items) => items[0] ?? "") };
}

export function isClozeTextReady(text: string): boolean {
  const { segments, solutions } = clozeSolutions(text);
  return solutions.length >= 1 && solutions.length <= maxClozeGaps
    && solutions.every((items) => items.length >= 1 && items.length <= 9 && items.every((word) => word.length > 0 && word.length <= 1000 && !word.includes("[[") && !word.includes("]]")))
    && segments.every((segment) => !segment.includes("[[") && !segment.includes("]]"));
}

/** A submitted cloze must use words from the combined bank (solutions + optional distractors). */
export function isClozeAnswer(words: string[], answer: unknown, distractors: readonly string[] = []): answer is string[] {
  if (!Array.isArray(answer) || answer.length !== words.length || answer.some((word) => typeof word !== "string" || !word.length)) return false;
  const remaining = [...words, ...distractors];
  for (const word of answer) {
    const index = remaining.indexOf(word);
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return true;
}

const item = z.object({ id: z.uuid(), text: z.string().max(1000) });
export const questionMediaSchema = z.object({ type: z.enum(["image", "audio"]), url: z.string().max(2048), mediaId: z.uuid().optional(), alt: z.string().max(1000).default("") }).refine((value) => !value.mediaId || !value.url);
export type QuestionMedia = z.infer<typeof questionMediaSchema>;
const choiceOptionSchema = z.object({ id: z.uuid(), text: z.string().max(1000), media: questionMediaSchema.optional() });
const matchPairSchema = z.object({ id: z.uuid(), left: z.string().max(1000), right: z.string().max(1000), leftMedia: questionMediaSchema.optional(), rightMedia: questionMediaSchema.optional() });
const freeTextSubQuestionSchema = z.object({ id: z.uuid(), prompt: z.string().max(4000), sampleAnswer: z.string().max(8000), criteria: z.string().max(4000).default("") });
const clozeItemSchema = z.object({ id: z.uuid(), prompt: z.string().max(4000).default(""), text: z.string().max(12000), distractors: z.array(z.string().trim().min(1).max(1000)).max(10).optional() });
export type FreeTextSubQuestion = z.infer<typeof freeTextSubQuestionSchema>;
export type ClozeItem = z.infer<typeof clozeItemSchema>;

export function isValidMediaSource(media: QuestionMedia): boolean {
  if (media.mediaId || isBuiltinExampleAssetUrl(media.url)) return true;
  try {
    const parsed = new URL(media.url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch { return false; }
}

export function questionMediaItems(question: {
  media?: QuestionMedia;
  options?: readonly { media?: QuestionMedia }[];
  pairs?: readonly { leftMedia?: QuestionMedia; rightMedia?: QuestionMedia }[];
  left?: readonly { media?: QuestionMedia }[];
  right?: readonly { media?: QuestionMedia }[];
}): QuestionMedia[] {
  return [
    ...(question.media ? [question.media] : []),
    ...(question.options?.flatMap((option) => option.media ? [option.media] : []) ?? []),
    ...(question.pairs?.flatMap((pair) => [...(pair.leftMedia ? [pair.leftMedia] : []), ...(pair.rightMedia ? [pair.rightMedia] : [])]) ?? []),
    ...(question.left?.flatMap((entry) => entry.media ? [entry.media] : []) ?? []),
    ...(question.right?.flatMap((entry) => entry.media ? [entry.media] : []) ?? []),
  ];
}

export function matchRightKey(pair: { right: string; rightMedia?: QuestionMedia }): string {
  if (!pair.rightMedia) return pair.right;
  const source = pair.rightMedia.mediaId || pair.rightMedia.url.trim();
  const raw = `${pair.rightMedia.type}:${source}|${pair.right.trim()}`;
  if (raw.length <= 1000) return raw;
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index++) hash = Math.imul(hash ^ raw.charCodeAt(index), 16777619) >>> 0;
  return `${raw.slice(0, 990)}#${hash.toString(36)}`;
}

const base = { id: z.uuid(), prompt: z.string().max(4000), explanation: z.string().max(4000).default(""), hint: z.string().max(2000).optional(), media: questionMediaSchema.optional() };
export const draftQuestionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("singleChoice"), options: z.array(choiceOptionSchema).min(2).max(9), correctOptionIds: z.array(z.uuid()).max(1), shuffleOptions: z.boolean().optional() }),
  z.object({ ...base, type: z.literal("multipleChoice"), options: z.array(choiceOptionSchema).min(2).max(9), correctOptionIds: z.array(z.uuid()).max(9), shuffleOptions: z.boolean().optional() }),
  z.object({ ...base, type: z.literal("match"), pairs: z.array(matchPairSchema).min(2).max(9) }),
  z.object({ ...base, type: z.literal("sort"), items: z.array(item).min(2).max(9) }),
  z.object({
    ...base, type: z.literal("cloze"), text: z.string().max(12000),
    inputMode: z.enum(["bank", "text"]).optional(),
    distractors: z.array(z.string().trim().min(1).max(1000)).max(10).optional(),
    caseSensitive: z.boolean().optional(),
    items: z.array(clozeItemSchema).max(20).optional(),
  }),
  z.object({ ...base, type: z.literal("freeText"), sampleAnswer: z.string().max(8000), criteria: z.string().max(4000), subQuestions: z.array(freeTextSubQuestionSchema).max(20).optional() }),
  z.object({ ...base, type: z.literal("numeric"), ...numericFields, ...numericRangeFields }),
  z.object({ ...base, type: z.literal("errorCorrection"), ...correctionFields }),
  z.object({ ...base, type: z.literal("categorize"), ...categoryFields }),
  z.object({ ...base, type: z.literal("imageLabel"), ...imageLabelFields }),
  z.object({ ...base, type: z.literal("shortAnswer"), ...shortAnswerFields }),
  z.object({ ...base, type: z.literal("trueFalse"), ...trueFalseFields }),
  z.object({ ...base, type: z.literal("imageHotspot"), ...imageHotspotFields }),
]).superRefine((question, context) => {
  const items = ("options" in question ? question.options : "pairs" in question ? question.pairs : "items" in question ? question.items : []) ?? [];
  if (new Set(items.map((item) => item.id)).size !== items.length || items.some((item) => item.id === question.id)) context.addIssue({ code: "custom", message: "duplicate_question_item_ids" });
  if ("correctOptionIds" in question && (new Set(question.correctOptionIds).size !== question.correctOptionIds.length || question.correctOptionIds.some((id) => !items.some((item) => item.id === id)))) context.addIssue({ code: "custom", message: "invalid_correct_options" });
  if (question.type === "categorize") {
    const ids = [...question.categories.map(item => item.id), ...question.items.map(item => item.id), question.id];
    if (new Set(ids).size !== ids.length || question.items.some(item => item.categoryIds.some(id => !question.categories.some(category => category.id === id)))) context.addIssue({ code: "custom", message: "invalid_categories" });
  }
  if (question.type === "imageLabel" && (new Set(question.markers.map(marker => marker.id)).size !== question.markers.length || question.markers.some(marker => marker.id === question.id))) context.addIssue({ code: "custom", message: "invalid_image_markers" });
  if (question.type === "imageHotspot" && (new Set(question.areas.map(area => area.id)).size !== question.areas.length || question.areas.some(area => area.id === question.id))) context.addIssue({ code: "custom", message: "invalid_image_hotspots" });
  if (question.type === "trueFalse") {
    const ids = [...question.statements.map(statement => statement.id), question.id];
    if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "duplicate_question_item_ids" });
  }
  if (question.type === "freeText" && question.subQuestions?.length) {
    const ids = [question.id, ...question.subQuestions.map((sub) => sub.id)];
    if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "duplicate_question_item_ids" });
  }
  if (question.type === "cloze" && question.items?.length) {
    const ids = [question.id, ...question.items.map((entry) => entry.id)];
    if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "duplicate_question_item_ids" });
  }
});
export type DraftQuestion = z.infer<typeof draftQuestionSchema>;
export type QuestionType = DraftQuestion["type"];

/** Normalize single-text and multi-item cloze questions into a uniform list of items. */
export function clozeEffectiveItems(question: Extract<DraftQuestion, { type: "cloze" }>): ClozeItem[] {
  if (question.items?.length) return question.items;
  return [{ id: question.id, prompt: "", text: question.text, ...(question.distractors ? { distractors: question.distractors } : {}) }];
}

export function isClozeAttemptValid(question: Extract<DraftQuestion, { type: "cloze" }>, answer: unknown): answer is string[] {
  if (!Array.isArray(answer)) return false;
  const effectiveItems = clozeEffectiveItems(question);
  const perItem = effectiveItems.map((entry) => clozeSolutions(entry.text));
  const totalGaps = perItem.reduce((sum, entry) => sum + entry.solutions.length, 0);
  if (answer.length !== totalGaps) return false;
  let offset = 0;
  for (let index = 0; index < effectiveItems.length; index++) {
    const count = perItem[index].solutions.length;
    const slice = answer.slice(offset, offset + count);
    offset += count;
    if (question.inputMode === "text") {
      if (!slice.every((word) => typeof word === "string" && word.trim().length > 0 && word.length <= 1000)) return false;
    } else if (!isClozeAnswer(perItem[index].solutions.map((s) => s[0] ?? ""), slice, effectiveItems[index].distractors ?? [])) {
      return false;
    }
  }
  return true;
}

export function createDraftQuestion(type: QuestionType): DraftQuestion {
  const base = { id: randomId(), prompt: "", explanation: "" };
  const item = () => ({ id: randomId(), text: "" });
  switch (type) {
    case "singleChoice": case "multipleChoice": return { ...base, type, options: [item(), item()], correctOptionIds: [], shuffleOptions: true };
    case "match": return { ...base, type, pairs: [0, 1].map(() => ({ id: randomId(), left: "", right: "" })) };
    case "sort": return { ...base, type, items: [item(), item()] };
    case "cloze": return { ...base, type, text: "" };
    case "freeText": return { ...base, type, sampleAnswer: "", criteria: "" };
    case "numeric": return { ...base, type, answer: null, tolerance: 0, unit: "", unitAliases: [] };
    case "errorCorrection": return { ...base, type, text: "", caseSensitive: true, requireCorrection: true, showErrorCount: false };
    case "categorize": return { ...base, type, categories: [item(), item()], items: [item(), item()].map(value => ({ ...value, categoryIds: [] })) };
    case "imageLabel": return { ...base, type, media: { type: "image", url: "", alt: "" }, markers: [{ id: randomId(), x: 50, y: 50, label: "" }] };
    case "shortAnswer": return { ...base, type, answer: "", alternatives: [], caseSensitive: false };
    case "trueFalse": return { ...base, type, statements: [{ id: randomId(), text: "", answer: null }, { id: randomId(), text: "", answer: null }] };
    case "imageHotspot": return { ...base, type, media: { type: "image", url: "", alt: "" }, areas: [] };
  }
}

/** Clone a question with fresh IDs for the question and every nested option, row, category or marker. */
export function duplicateDraftQuestion(question: DraftQuestion): DraftQuestion {
  const media = question.media ? { ...question.media } : undefined;
  const base = { ...question, id: randomId(), ...(media ? { media } : {}) };
  switch (base.type) {
    case "singleChoice":
    case "multipleChoice": {
      const idMap = new Map(base.options.map((option) => [option.id, randomId()]));
      return {
        ...base,
        options: base.options.map((option) => ({ ...option, id: idMap.get(option.id)!, ...(option.media ? { media: { ...option.media } } : {}) })),
        correctOptionIds: base.correctOptionIds.map((id) => idMap.get(id)!).filter(Boolean),
      };
    }
    case "match":
      return { ...base, pairs: base.pairs.map((pair) => ({ ...pair, id: randomId(), ...(pair.leftMedia ? { leftMedia: { ...pair.leftMedia } } : {}), ...(pair.rightMedia ? { rightMedia: { ...pair.rightMedia } } : {}) })) };
    case "sort":
      return { ...base, items: base.items.map((entry) => ({ ...entry, id: randomId() })) };
    case "cloze":
      return {
        ...base,
        ...(base.distractors ? { distractors: [...base.distractors] } : {}),
        ...(base.items ? { items: base.items.map((entry) => ({ ...entry, id: randomId(), ...(entry.distractors ? { distractors: [...entry.distractors] } : {}) })) } : {}),
      };
    case "freeText":
      return {
        ...base,
        ...(base.subQuestions ? { subQuestions: base.subQuestions.map((sub) => ({ ...sub, id: randomId() })) } : {}),
      };
    case "numeric":
      return { ...base, unitAliases: [...base.unitAliases] };
    case "categorize": {
      const categoryMap = new Map(base.categories.map((category) => [category.id, randomId()]));
      return {
        ...base,
        categories: base.categories.map((category) => ({ ...category, id: categoryMap.get(category.id)! })),
        items: base.items.map((entry) => ({ ...entry, id: randomId(), categoryIds: entry.categoryIds.map((id) => categoryMap.get(id)!).filter(Boolean) })),
      };
    }
    case "imageLabel":
      return { ...base, markers: base.markers.map((marker) => ({ ...marker, id: randomId() })) };
    case "shortAnswer":
      return { ...base, alternatives: [...base.alternatives] };
    case "trueFalse":
      return { ...base, statements: base.statements.map((statement) => ({ ...statement, id: randomId() })) };
    case "imageHotspot":
      return { ...base, areas: base.areas.map((area) => ({ ...area, id: randomId() })) };
    default:
      return base;
  }
}

export function questionSummaryPrompt(
  question: { prompt: string; areas?: readonly { prompt: string }[]; prompts?: readonly { prompt: string }[]; subQuestions?: readonly { prompt: string }[]; items?: readonly { prompt?: string; text?: string }[] },
  fallback = "Bildbereich markieren",
): string {
  const direct = question.prompt.trim();
  if (direct) return direct;
  const entries = (question.areas ?? question.prompts ?? question.subQuestions ?? question.items ?? [])
    .map((item, index) => {
      const text = ("prompt" in item && typeof item.prompt === "string" ? item.prompt : "").trim();
      return text ? `${index + 1}. ${text}` : "";
    })
    .filter(Boolean);
  return entries.join(" · ") || fallback;
}

export function isQuestionReady(question: DraftQuestion): boolean {
  return questionReadinessIssues(question).length === 0;
}

/** The preview can show unfinished questions without pretending they can be graded. */
export function questionReadinessIssues(question: DraftQuestion) {
  const issues: ("prompt" | "mediaSource" | "imageAlt" | "choiceOptions" | "correctOptions" | "pairs" | "sortItems" | "clozeText" | "sampleAnswer" | "criteria" | "numericAnswer" | "correctionText" | "categories" | "imageMarkers" | "shortAnswer" | "trueFalseAnswer" | "imageHotspots")[] = [];
  const pushIssue = (issue: (typeof issues)[number]) => { if (!issues.includes(issue)) issues.push(issue); };
  const hasSubPrompts = (question.type === "freeText" && Boolean(question.subQuestions?.length))
    || (question.type === "cloze" && Boolean(question.items?.length) && question.items!.some((entry) => entry.prompt.trim()));
  if (question.type !== "imageHotspot" && !hasSubPrompts && !question.prompt.trim()) issues.push("prompt");
  if (question.media && !isValidMediaSource(question.media)) pushIssue("mediaSource");
  const checkItemMedia = (_text: string, media?: QuestionMedia) => {
    if (!media) return;
    if (!isValidMediaSource(media)) pushIssue("mediaSource");
  };
  const distinctText = (values: string[]) => values.every((value) => value.trim()) && new Set(values.map((value) => value.trim().toLocaleLowerCase("de"))).size === values.length;
  const distinctEntries = (entries: { text: string; media?: QuestionMedia }[]) => {
    if (entries.some((entry) => !entry.text.trim() && !entry.media)) return false;
    const keys = entries.map((entry) => `${entry.media ? `${entry.media.type}:${(entry.media.mediaId || entry.media.url.trim()).toLowerCase()}` : ""}|${entry.text.trim().toLocaleLowerCase("de")}`);
    return new Set(keys).size === keys.length;
  };
  if (isExtendedQuestion(question)) for (const issue of extendedQuestionIssues(question)) pushIssue(issue);
  if ((question.type === "imageLabel" && question.media?.type !== "image")) pushIssue("imageMarkers");
  if (question.type === "imageHotspot" && question.media?.type !== "image") pushIssue("imageHotspots");
  switch (question.type) {
    case "singleChoice": case "multipleChoice":
      for (const option of question.options) checkItemMedia(option.text, option.media);
      if (!distinctEntries(question.options)) issues.push("choiceOptions");
      if (!question.correctOptionIds.length) issues.push("correctOptions");
      break;
    case "match":
      for (const pair of question.pairs) { checkItemMedia(pair.left, pair.leftMedia); checkItemMedia(pair.right, pair.rightMedia); }
      if (!distinctEntries(question.pairs.map((pair) => ({ text: pair.left, media: pair.leftMedia }))) || !distinctEntries(question.pairs.map((pair) => ({ text: pair.right, media: pair.rightMedia })))) issues.push("pairs");
      break;
    case "sort": if (!distinctText(question.items.map((item) => item.text))) issues.push("sortItems"); break;
    case "cloze": {
      if (question.items?.length) {
        let totalGaps = 0;
        const valid = question.items.every((entry) => {
          totalGaps += clozeSolutions(entry.text).solutions.length;
          return isClozeTextReady(entry.text);
        });
        if (!valid || totalGaps > 100) issues.push("clozeText");
      } else if (!isClozeTextReady(question.text)) {
        issues.push("clozeText");
      }
      break;
    }
    case "freeText":
      if (question.subQuestions?.length) {
        if (question.subQuestions.some((sub) => !sub.prompt.trim())) pushIssue("prompt");
        if (question.subQuestions.some((sub) => !sub.sampleAnswer.trim())) pushIssue("sampleAnswer");
      } else {
        if (!question.sampleAnswer.trim()) issues.push("sampleAnswer");
        if (!question.criteria.trim()) issues.push("criteria");
      }
      break;
  }
  return issues;
}

export type Grade = "correct" | "incorrect" | "ungraded";
export type QuestionPartState = "correct" | "incorrect";
export type QuestionFeedbackParts = { correctCount: number; totalCount: number; states: Record<string, QuestionPartState> };

function clozeEntryMatches(solutions: string[], value: string, inputMode: "bank" | "text" | undefined, caseSensitive: boolean | undefined): boolean {
  if (inputMode !== "text") return solutions[0] === value;
  const key = (text: string) => caseSensitive === false ? normalizeText(text).toLocaleLowerCase("de") : normalizeText(text);
  return solutions.some((item) => key(item) === key(value));
}

export function gradeAnswer(question: DraftQuestion, answer: unknown): Grade {
  if (!isQuestionReady(question)) return "ungraded";
  if (question.type === "freeText") return "ungraded";
  if (isExtendedQuestion(question)) return gradeExtendedAnswer(question, answer);
  if (question.type === "cloze") {
    if (!isClozeAttemptValid(question, answer)) return "incorrect";
    const allSolutions = clozeEffectiveItems(question).flatMap((entry) => clozeSolutions(entry.text).solutions);
    return allSolutions.every((items, index) => clozeEntryMatches(items, answer[index], question.inputMode, question.caseSensitive)) ? "correct" : "incorrect";
  }
  if (question.type === "match") {
    if (answer === null || typeof answer !== "object" || Array.isArray(answer)) return "incorrect";
    const pairs = answer as Record<string, unknown>;
    return Object.keys(pairs).length === question.pairs.length && question.pairs.every((pair) => pairs[pair.id] === pair.id || pairs[pair.id] === matchRightKey(pair)) ? "correct" : "incorrect";
  }
  if (!Array.isArray(answer) || answer.some((id) => typeof id !== "string") || new Set(answer).size !== answer.length) return "incorrect";
  if (question.type === "sort") return answer.length === question.items.length && question.items.every((item, index) => item.id === answer[index]) ? "correct" : "incorrect";
  return answer.length === question.correctOptionIds.length && question.correctOptionIds.every((id) => answer.includes(id)) ? "correct" : "incorrect";
}

/** Per-part evaluation for learner and preview feedback after submission. */
export function questionFeedbackParts(question: DraftQuestion, answer: unknown): QuestionFeedbackParts | null {
  switch (question.type) {
    case "singleChoice":
    case "multipleChoice": {
      if (!Array.isArray(answer)) return null;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const id of answer) {
        if (typeof id !== "string") continue;
        const ok = question.correctOptionIds.includes(id);
        states[id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.type === "multipleChoice" ? question.correctOptionIds.length : 1, states };
    }
    case "match": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
      const map = answer as Record<string, unknown>;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const pair of question.pairs) {
        const ok = map[pair.id] === pair.id || map[pair.id] === matchRightKey(pair);
        states[pair.id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.pairs.length, states };
    }
    case "sort": {
      if (!Array.isArray(answer)) return null;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const [index, entry] of question.items.entries()) {
        const ok = answer[index] === entry.id;
        states[String(index)] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.items.length, states };
    }
    case "cloze": {
      if (!Array.isArray(answer)) return null;
      const allSolutions = clozeEffectiveItems(question).flatMap((entry) => clozeSolutions(entry.text).solutions);
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const [index, items] of allSolutions.entries()) {
        const ok = typeof answer[index] === "string" && clozeEntryMatches(items, answer[index], question.inputMode, question.caseSensitive);
        states[String(index)] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: allSolutions.length, states };
    }
    case "categorize": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
      const map = answer as Record<string, unknown>;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const entry of question.items) {
        const ids = typeof map[entry.id] === "string" ? [map[entry.id] as string] : Array.isArray(map[entry.id]) ? map[entry.id] as string[] : [];
        const ok = ids.length === entry.categoryIds.length && entry.categoryIds.every((id) => ids.includes(id));
        states[entry.id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.items.length, states };
    }
    case "errorCorrection": {
      if (!Array.isArray(answer)) return null;
      const { tokens, errors } = correctionParts(question.text);
      const key = (text: string) => question.caseSensitive ? normalizeText(text) : normalizeText(text).toLocaleLowerCase("de");
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const [index, token] of tokens.entries()) {
        if (!answer[index]) continue;
        const ok = question.requireCorrection === false
          ? token.marked
          : token.solutions.some((solution) => key(solution) === key(String(answer[index])));
        states[String(index)] = ok ? "correct" : "incorrect";
        if (token.marked && ok) correctCount++;
      }
      return { correctCount, totalCount: errors, states };
    }
    case "imageLabel": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
      const map = answer as Record<string, unknown>;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const marker of question.markers) {
        const ok = map[marker.id] === marker.label;
        states[marker.id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.markers.length, states };
    }
    case "trueFalse": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
      const map = answer as Record<string, unknown>;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const statement of question.statements) {
        const value = map[statement.id];
        if (value !== "true" && value !== "false") return null;
        const ok = (value === "true") === statement.answer;
        states[statement.id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.statements.length, states };
    }
    case "imageHotspot": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return null;
      const map = answer as Record<string, unknown>;
      const states: Record<string, QuestionPartState> = {};
      let correctCount = 0;
      for (const area of question.areas) {
        const point = map[area.id];
        if (!point || typeof point !== "object" || Array.isArray(point) || typeof (point as { x?: unknown }).x !== "number" || typeof (point as { y?: unknown }).y !== "number") continue;
        const ok = pointInHotspot(area, point as { x: number; y: number });
        states[area.id] = ok ? "correct" : "incorrect";
        if (ok) correctCount++;
      }
      return { correctCount, totalCount: question.areas.length, states };
    }
    default:
      return null;
  }
}

export type QuizState = { active: string[]; repeat: string[]; passed: string[]; mistakes: string[]; deferred?: string[]; skipped?: string[]; phase: "answer" | "feedback" | "complete" | "deferred"; result: Exclude<Grade, "ungraded"> | null; round: number };
export function startQuiz(ids: string[]): QuizState {
  const active = [...new Set(ids)];
  return { active, repeat: [], passed: [], mistakes: [], deferred: [], phase: active.length ? "answer" : "complete", result: null, round: 1 };
}
export function submitQuiz(state: QuizState, correct: boolean): QuizState {
  if (state.phase !== "answer" || !state.active.length) return state;
  const id = state.active[0];
  return { ...state, phase: "feedback", result: correct ? "correct" : "incorrect", passed: correct ? [...state.passed, id] : state.passed, repeat: correct ? state.repeat : [...state.repeat, id], mistakes: correct || state.mistakes.includes(id) ? state.mistakes : [...state.mistakes, id] };
}
export function advanceQuiz(state: QuizState): QuizState {
  if (state.phase !== "feedback") return state;
  const remaining = state.active.slice(1);
  if (remaining.length) return { ...state, active: remaining, phase: "answer", result: null };
  if (state.repeat.length) return { ...state, active: state.repeat, repeat: [], phase: "answer", result: null, round: state.round + 1 };
  return { ...state, active: [], phase: state.deferred?.length ? "deferred" : "complete", result: null };
}

export function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

/** Defer without awarding credit or adding a failed attempt. */
export function deferQuiz(state: QuizState): QuizState {
  if (state.phase !== "answer" || !state.active.length) return state;
  const id = state.active[0];
  return advanceQuiz({ ...state, phase: "feedback", result: null, repeat: state.repeat.filter(item => item !== id), deferred: [...new Set([...(state.deferred ?? []), id])] });
}
export function resumeDeferredQuiz(state: QuizState): QuizState {
  if (state.phase !== "deferred" || !state.deferred?.length) return state;
  return { ...state, active: state.deferred, deferred: [], phase: "answer", result: null, round: state.round + 1 };
}

/** A reported problem removes the task from this run without grading it. */
export function skipQuiz(state: QuizState): QuizState {
  if (state.phase !== "answer" || !state.active.length) return state;
  const id = state.active[0];
  return advanceQuiz({ ...state, phase: "feedback", result: null, repeat: state.repeat.filter(item => item !== id), skipped: [...new Set([...(state.skipped ?? []), id])] });
}
