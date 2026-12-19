import { z } from "zod";

export const numericFields = {
  answer: z.number().finite().nullable(), tolerance: z.number().finite().nonnegative().default(0),
  unit: z.string().trim().max(40).default(""), unitAliases: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
};
export const numericRangeFields = {
  mode: z.enum(["exact", "range"]).optional(),
  min: z.number().finite().nullable().optional(),
  max: z.number().finite().nullable().optional(),
};
export const correctionFields = {
  text: z.string().max(12000), caseSensitive: z.boolean().default(true),
  requireCorrection: z.boolean().default(true), showErrorCount: z.boolean().default(false),
};
const categoryItem = z.object({
  id: z.uuid(), text: z.string().max(1000),
  categoryIds: z.array(z.uuid()).max(9).refine(ids => new Set(ids).size === ids.length, "duplicate_categories").optional(),
  // Normalize existing drafts, imports and published snapshots at the read boundary.
  categoryId: z.uuid().nullable().optional(),
}).transform(({ categoryId, categoryIds, ...item }) => ({ ...item, categoryIds: categoryIds ?? (categoryId ? [categoryId] : []) }));
export const categoryFields = {
  categories: z.array(z.object({ id: z.uuid(), text: z.string().max(1000) })).min(2).max(9),
  items: z.array(categoryItem).min(2).max(20),
};
export const imageLabelFields = {
  markers: z.array(z.object({ id: z.uuid(), x: z.number().finite().min(0).max(100), y: z.number().finite().min(0).max(100), label: z.string().max(1000) })).min(1).max(9),
};
export const shortAnswerFields = {
  answer: z.string().max(1000),
  alternatives: z.array(z.string().trim().min(1).max(1000)).max(10).default([]),
  caseSensitive: z.boolean().default(false),
};
export const trueFalseStatementSchema = z.object({
  id: z.uuid(),
  text: z.string().max(1000),
  answer: z.boolean().nullable(),
});
export const trueFalseFields = {
  statements: z.array(trueFalseStatementSchema).min(2).max(20),
};
export const hotspotAreaSchema = z.object({
  id: z.uuid(),
  shape: z.enum(["rect", "circle"]),
  x: z.number().finite().min(0).max(100),
  y: z.number().finite().min(0).max(100),
  width: z.number().finite().min(3).max(100),
  height: z.number().finite().min(3).max(100),
  prompt: z.string().max(1000).default(""),
});
export type HotspotArea = z.infer<typeof hotspotAreaSchema>;
export const imageHotspotFields = {
  areas: z.array(hotspotAreaSchema).max(9),
};

export type NumericQuestion = { type: "numeric" } & z.infer<z.ZodObject<typeof numericFields & typeof numericRangeFields>>;
export type CorrectionQuestion = { type: "errorCorrection" } & z.infer<z.ZodObject<typeof correctionFields>>;
export type CategoryQuestion = { type: "categorize" } & z.infer<z.ZodObject<typeof categoryFields>>;
export type ImageLabelQuestion = { type: "imageLabel" } & z.infer<z.ZodObject<typeof imageLabelFields>>;
export type ShortAnswerQuestion = { type: "shortAnswer" } & z.infer<z.ZodObject<typeof shortAnswerFields>>;
export type TrueFalseQuestion = { type: "trueFalse" } & z.infer<z.ZodObject<typeof trueFalseFields>>;
export type ImageHotspotQuestion = { type: "imageHotspot" } & z.infer<z.ZodObject<typeof imageHotspotFields>>;
export type ExtendedQuestion = NumericQuestion | CorrectionQuestion | CategoryQuestion | ImageLabelQuestion | ShortAnswerQuestion | TrueFalseQuestion | ImageHotspotQuestion;

export function isExtendedQuestion(question: { type: string }): question is ExtendedQuestion {
  return ["numeric", "errorCorrection", "categorize", "imageLabel", "shortAnswer", "trueFalse", "imageHotspot"].includes(question.type);
}

/** Whitespace stays in segments; the DTO exposes every token without its corrections. */
export function correctionParts(text: string) {
  const segments: string[] = [], tokens: { text: string; solutions: string[]; marked: boolean }[] = [];
  let end = 0, errors = 0;
  const append = (start: number, stop: number, value: string, solutions: string[], marked = false) => {
    segments.push(text.slice(end, start)); tokens.push({ text: value, solutions, marked }); end = stop;
  };
  const plain = (start: number, stop: number) => {
    for (const match of text.slice(start, stop).matchAll(/\S+/g)) append(start + match.index, start + match.index + match[0].length, match[0], []);
  };
  for (const match of text.matchAll(/\[\[([^\[\]]*)\]\]/g)) {
    plain(end, match.index);
    const [wrong, ...solutions] = match[1].split("|").map(value => value.trim());
    append(match.index, match.index + match[0].length, wrong, solutions, true); errors++;
  }
  plain(end, text.length); segments.push(text.slice(end));
  return { segments, tokens, errors };
}

export function parseNumericAnswer(value: string): number | null {
  const source = value.trim().replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(source)) return null;
  const number = Number(source);
  return Number.isFinite(number) ? number : null;
}

export function pointInHotspot(area: HotspotArea, point: { x: number; y: number }): boolean {
  const rx = area.width / 2, ry = area.height / 2;
  if (rx <= 0 || ry <= 0) return false;
  if (area.shape === "rect") return Math.abs(point.x - area.x) <= rx && Math.abs(point.y - area.y) <= ry;
  return ((point.x - area.x) / rx) ** 2 + ((point.y - area.y) / ry) ** 2 <= 1;
}

const normalize = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ");
const distinct = (values: string[]) => values.every(value => value.trim()) && new Set(values.map(value => normalize(value).toLocaleLowerCase("de"))).size === values.length;

export function extendedQuestionIssues(question: ExtendedQuestion): ("numericAnswer" | "correctionText" | "categories" | "imageMarkers" | "shortAnswer" | "trueFalseAnswer" | "imageHotspots")[] {
  switch (question.type) {
    case "numeric": {
      if (question.mode === "range") {
        return question.min !== null && question.min !== undefined && question.max !== null && question.max !== undefined
          && Number.isFinite(question.min) && Number.isFinite(question.max) && question.min <= question.max
          ? [] : ["numericAnswer"];
      }
      return question.answer !== null && Number.isFinite(question.answer) && Number.isFinite(question.tolerance) && question.tolerance >= 0 ? [] : ["numericAnswer"];
    }
    case "errorCorrection": {
      const { segments, tokens, errors } = correctionParts(question.text);
      const valid = errors >= 1 && errors <= 20 && tokens.length <= 100 && tokens.every(token => token.text.trim() && token.text.length <= 1000 && !token.text.includes("[[") && !token.text.includes("]]"))
        && (question.requireCorrection === false || tokens.filter(token => token.solutions.length).length === errors)
        && tokens.every(token => token.solutions.length <= 9 && token.solutions.every(value => value.length > 0 && value.length <= 1000 && !value.includes("[[") && !value.includes("]]")))
        && segments.every(value => !value.includes("[[") && !value.includes("]]"));
      return valid ? [] : ["correctionText"];
    }
    case "categorize": return distinct(question.categories.map(item => item.text)) && distinct(question.items.map(item => item.text)) && question.items.every(item => item.categoryIds.length > 0 && new Set(item.categoryIds).size === item.categoryIds.length && item.categoryIds.every(id => question.categories.some(category => category.id === id))) ? [] : ["categories"];
    case "imageLabel": return distinct(question.markers.map(marker => marker.label)) && new Set(question.markers.map(marker => `${marker.x}:${marker.y}`)).size === question.markers.length ? [] : ["imageMarkers"];
    case "shortAnswer": return question.answer.trim() && question.answer.length <= 1000 ? [] : ["shortAnswer"];
    case "trueFalse": return question.statements.length >= 2 && distinct(question.statements.map(statement => statement.text)) && question.statements.every(statement => typeof statement.answer === "boolean") ? [] : ["trueFalseAnswer"];
    case "imageHotspot": return question.areas.length >= 1 && question.areas.length <= 9 && distinct(question.areas.map(area => area.prompt)) ? [] : ["imageHotspots"];
  }
}

/** Check answer shape separately from correctness: wrong answers remain valid attempts. */
export function isExtendedAnswer(question: ExtendedQuestion, answer: unknown): boolean {
  switch (question.type) {
    case "numeric": return Array.isArray(answer) && answer.length === 2 && typeof answer[0] === "string" && typeof answer[1] === "string" && answer[0].length <= 80 && answer[1].length <= 40 && parseNumericAnswer(answer[0]) !== null;
    case "errorCorrection": return Array.isArray(answer) && answer.length === correctionParts(question.text).tokens.length && answer.every(value => typeof value === "string" && value.length <= 1000) && answer.some(value => value.trim());
    case "categorize": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      return Object.keys(map).length === question.items.length && question.items.every(item => {
        if (!Object.hasOwn(map, item.id)) return false;
        // Saved answers from the earlier single-category editor remain valid.
        const ids = typeof map[item.id] === "string" ? [map[item.id]] : map[item.id];
        return Array.isArray(ids) && ids.length > 0 && ids.length <= question.categories.length && new Set(ids).size === ids.length
          && ids.every(id => typeof id === "string" && question.categories.some(category => category.id === id));
      });
    }
    case "imageLabel": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      const items = question.markers;
      return Object.keys(map).length === items.length && items.every(item => Object.hasOwn(map, item.id)) && Object.values(map).every(value => typeof value === "string" && question.markers.some(marker => marker.label === value))
        && new Set(Object.values(map)).size === items.length;
    }
    case "shortAnswer": return typeof answer === "string" && Boolean(answer.trim()) && answer.length <= 1000;
    case "trueFalse": {
      if (!answer || typeof answer !== "object" || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      return Object.keys(map).length === question.statements.length
        && question.statements.every(statement => Object.hasOwn(map, statement.id) && (map[statement.id] === "true" || map[statement.id] === "false"));
    }
    case "imageHotspot": {
      if (!question.areas.length || !answer || typeof answer !== "object" || Array.isArray(answer)) return false;
      const map = answer as Record<string, unknown>;
      return Object.keys(map).length === question.areas.length && question.areas.every(area => {
        if (!Object.hasOwn(map, area.id)) return false;
        const point = map[area.id];
        return Boolean(point) && typeof point === "object" && !Array.isArray(point)
          && typeof (point as { x?: unknown }).x === "number" && typeof (point as { y?: unknown }).y === "number"
          && Number.isFinite((point as { x: number }).x) && Number.isFinite((point as { y: number }).y)
          && (point as { x: number }).x >= 0 && (point as { x: number }).x <= 100
          && (point as { y: number }).y >= 0 && (point as { y: number }).y <= 100;
      });
    }
  }
}

export function gradeExtendedAnswer(question: ExtendedQuestion, answer: unknown): "correct" | "incorrect" {
  if (!isExtendedAnswer(question, answer)) return "incorrect";
  if (question.type === "numeric") {
    const [value, unit] = answer as string[];
    const number = parseNumericAnswer(value)!;
    const inRange = question.mode === "range"
      ? (() => {
        const low = question.min!, high = question.max!;
        const eps = Number.EPSILON * Math.min(1, Math.max(Math.abs(number), Math.abs(low), Math.abs(high))) * 4;
        return number >= low - eps && number <= high + eps;
      })()
      : (() => {
        const expected = question.answer!;
        return (number >= expected - question.tolerance && number <= expected + question.tolerance)
          || Math.abs(number - expected) <= Number.EPSILON * Math.min(1, Math.max(Math.abs(number), Math.abs(expected))) * 4;
      })();
    const units = question.unit ? [question.unit, ...question.unitAliases] : [""];
    return inRange && units.some(expected => normalize(expected) === normalize(unit)) ? "correct" : "incorrect";
  }
  if (question.type === "errorCorrection") {
    const values = answer as string[];
    if (question.requireCorrection === false) return correctionParts(question.text).tokens.every((token, index) => token.marked === Boolean(values[index])) ? "correct" : "incorrect";
    const key = (value: string) => question.caseSensitive ? normalize(value) : normalize(value).toLocaleLowerCase("de");
    return correctionParts(question.text).tokens.every((token, index) => token.solutions.length ? token.solutions.some(value => key(value) === key(values[index])) : values[index] === "") ? "correct" : "incorrect";
  }
  if (question.type === "categorize") {
    const values = answer as Record<string, string | string[]>;
    return question.items.every(item => {
      const ids = typeof values[item.id] === "string" ? [values[item.id]] : values[item.id] as string[];
      return ids.length === item.categoryIds.length && item.categoryIds.every(id => ids.includes(id));
    }) ? "correct" : "incorrect";
  }
  if (question.type === "shortAnswer") {
    const key = (value: string) => question.caseSensitive ? normalize(value) : normalize(value).toLocaleLowerCase("de");
    const submitted = key(answer as string);
    return [question.answer, ...question.alternatives].some(expected => key(expected) === submitted) ? "correct" : "incorrect";
  }
  if (question.type === "trueFalse") {
    const values = answer as Record<string, "true" | "false">;
    return question.statements.every(statement => (values[statement.id] === "true") === statement.answer) ? "correct" : "incorrect";
  }
  if (question.type === "imageHotspot") {
    const values = answer as Record<string, { x: number; y: number }>;
    return question.areas.every(area => pointInHotspot(area, values[area.id])) ? "correct" : "incorrect";
  }
  const values = answer as Record<string, string>;
  return question.markers.every(marker => values[marker.id] === marker.label) ? "correct" : "incorrect";
}

export function extendedSolution(question: ExtendedQuestion): string {
  switch (question.type) {
    case "numeric": return question.mode === "range"
      ? `${question.min} – ${question.max}${question.unit ? ` ${question.unit}` : ""}`
      : `${question.answer}${question.unit ? ` ${question.unit}` : ""}${question.tolerance ? ` (± ${question.tolerance})` : ""}`;
    case "errorCorrection": {
      const { segments, tokens } = correctionParts(question.text);
      if (question.requireCorrection === false) return tokens.filter(token => token.marked).map(token => token.text).join(", ");
      return tokens.map((token, index) => `${segments[index]}${token.solutions[0] ?? token.text}`).join("") + segments[tokens.length];
    }
    case "categorize": return question.items.map(item => `${item.text} → ${question.categories.filter(category => item.categoryIds.includes(category.id)).map(category => category.text).join(", ")}`).join("\n");
    case "imageLabel": return question.markers.map((marker, index) => `${index + 1}: ${marker.label}`).join("\n");
    case "shortAnswer": return question.alternatives.length ? `${question.answer} (${question.alternatives.join(", ")})` : question.answer;
    case "trueFalse": return question.statements.map(statement => `${statement.text} → ${statement.answer ? "Wahr" : "Falsch"}`).join("\n");
    case "imageHotspot": return question.areas.map((area, index) => `${index + 1}: ${area.prompt}`).join("\n");
  }
}
