"use client";

import { Fragment } from "react";
import type { LearningAnswer, LearningQuestion } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import { parseNumericAnswer, type HotspotArea } from "@/lib/schreibwerkstatt/domain/question-formats";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { ImageLabelFields } from "./image-label-fields";
import { HotspotQuestionImage } from "./hotspot-question-image";
import { CategoryMatrix } from "./category-matrix";
import { TrueFalseMatrix } from "./true-false-matrix";

export type FormatQuestion = Extract<LearningQuestion, { type: "numeric" | "errorCorrection" | "categorize" | "imageLabel" | "shortAnswer" | "trueFalse" | "imageHotspot" }>;
export type FormatAnswerState = { answer: LearningAnswer; complete: boolean };
export function isFormatQuestion(question: LearningQuestion): question is FormatQuestion {
  return ["numeric", "errorCorrection", "categorize", "imageLabel", "shortAnswer", "trueFalse", "imageHotspot"].includes(question.type);
}
export function formatAnswerState(question: FormatQuestion, saved?: LearningAnswer): FormatAnswerState {
  if (question.type === "numeric") {
    const answer = Array.isArray(saved) && saved.length === 2 && saved.every(item => typeof item === "string") ? saved : ["", ""];
    return { answer, complete: parseNumericAnswer(answer[0]) !== null && (!question.unitRequired || Boolean(answer[1].trim())) };
  }
  if (question.type === "shortAnswer") {
    const answer = typeof saved === "string" ? saved : "";
    return { answer, complete: Boolean(answer.trim()) };
  }
  if (question.type === "trueFalse") {
    const savedMap = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    const answer = Object.fromEntries(question.statements.flatMap((statement): [string, "true" | "false"][] => {
      const entry = savedMap[statement.id];
      return entry === "true" || entry === "false" ? [[statement.id, entry]] : [];
    })) as Record<string, "true" | "false">;
    return { answer, complete: question.statements.every((statement) => answer[statement.id] === "true" || answer[statement.id] === "false") };
  }
  if (question.type === "imageHotspot") {
    const savedMap = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    const answer = Object.fromEntries(question.prompts.flatMap((item): [string, { x: number; y: number }][] => {
      const point = savedMap[item.id];
      return Boolean(point) && typeof point === "object" && !Array.isArray(point)
        && typeof (point as { x?: unknown }).x === "number" && typeof (point as { y?: unknown }).y === "number"
        ? [[item.id, point as { x: number; y: number }]] : [];
    })) as Record<string, { x: number; y: number }>;
    return { answer, complete: question.prompts.length > 0 && question.prompts.every(item => Boolean(answer[item.id])) };
  }
  if (question.type === "errorCorrection") {
    const answer = Array.isArray(saved) && saved.length === question.tokens.length && saved.every(item => typeof item === "string") ? saved : question.tokens.map(() => "");
    return { answer, complete: answer.some(value => value !== "") && answer.every(value => value === "" || Boolean(value.trim())) };
  }
  const savedMap = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  if (question.type === "categorize") {
    const answer = Object.fromEntries(question.items.map(item => {
      const entry = savedMap[item.id];
      const ids = typeof entry === "string" ? [entry] : Array.isArray(entry) ? entry : [];
      return [item.id, [...new Set(ids.filter(id => question.categories.some(category => category.id === id)))]];
    })) as Record<string, string[]>;
    return { answer, complete: question.items.every(item => answer[item.id].length > 0) };
  }
  const answer = Object.fromEntries(Object.entries(savedMap).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  return { answer, complete: question.markers.every(marker => Boolean(answer[marker.id])) && new Set(Object.values(answer)).size === question.markers.length };
}

export function ExtendedAnswerFields({ question, value, onChange, disabled, labels, partStates, revealedHotspots }: {
  question: FormatQuestion; value: FormatAnswerState; onChange: (value: FormatAnswerState) => void; disabled: boolean; labels: Dictionary["workshop"]["quiz"];
  partStates?: Record<string, "correct" | "incorrect">;
  revealedHotspots?: HotspotArea[];
}) {
  const t = labels.formats;
  const update = (answer: LearningAnswer) => onChange(formatAnswerState(question, answer));
  if (question.type === "numeric") {
    const answer = value.answer as string[];
    return <div className="numeric-answer"><p className="muted">{t.numericHint}</p><label className="field-label">{t.number}<input type="text" inputMode="decimal" maxLength={80} value={answer[0]} disabled={disabled} onChange={event => update([event.target.value, answer[1]])} /></label>{question.unitRequired && <label className="field-label">{t.unit}<input type="text" maxLength={40} value={answer[1]} disabled={disabled} onChange={event => update([answer[0], event.target.value])} /></label>}</div>;
  }
  if (question.type === "shortAnswer") {
    const answer = value.answer as string;
    return <div className="short-answer"><label className="field-label">{t.shortAnswer}<input type="text" autoComplete="off" maxLength={1000} value={answer} disabled={disabled} onChange={event => update(event.target.value)} /></label></div>;
  }
  if (question.type === "trueFalse") {
    const answer = value.answer as Record<string, "true" | "false">;
    return <div className="category-answer"><TrueFalseMatrix statements={question.statements} value={answer} labels={t} disabled={disabled} rowStates={partStates}
      onSelect={(statementId, choice) => update({ ...answer, [statementId]: choice })} /></div>;
  }
  if (question.type === "imageHotspot") {
    const clicks = value.answer as Record<string, { x: number; y: number }>;
    return <HotspotQuestionImage media={question.media} prompts={question.prompts} clicks={clicks} disabled={disabled} labels={t} partStates={partStates} revealedAreas={revealedHotspots} onClicksChange={update} />;
  }
  if (question.type === "errorCorrection") {
    const answer = value.answer as string[];
    const selected = answer.flatMap((entry, index) => entry !== "" ? [index] : []);
    return <div className="correction-answer">
      <p className="correction-hint">{question.requireCorrection === false ? t.markErrorsHint : t.correctionHint}</p>
      {question.errorCount !== undefined && <p className="correction-count">{question.errorCount === 1 ? t.errorCountOne : t.errorCount.replace("{count}", String(question.errorCount))}</p>}
      <p className="correction-text">{question.tokens.map((token, index) => <Fragment key={index}>{question.segments[index]}<button type="button" className={`correction-token${partStates?.[String(index)] ? ` is-${partStates[String(index)]}` : ""}`} aria-pressed={answer[index] !== ""} aria-label={t.selectToken.replace("{word}", token).replace("{number}", String(index + 1))} disabled={disabled} onClick={() => update(answer.map((entry, current) => current === index ? entry === "" ? token : "" : entry))}>{token}</button></Fragment>)}{question.segments[question.tokens.length]}</p>
      {question.requireCorrection !== false && selected.length > 0 && <div className="correction-inputs">{selected.map(index => <label className={`field-label correction-field${partStates?.[String(index)] ? ` is-${partStates[String(index)]}` : ""}`} key={index}>{t.correctionFor.replace("{word}", question.tokens[index]).replace("{number}", String(index + 1))}<input type="text" autoComplete="off" maxLength={1000} disabled={disabled} value={answer[index] === " " ? "" : answer[index]} onChange={event => update(answer.map((entry, current) => current === index ? event.target.value || " " : entry))} /></label>)}</div>}
    </div>;
  }
  if (question.type === "categorize") {
    const answer = value.answer as Record<string, string[]>;
    return <div className="category-answer"><p className="muted">{t.categoryHint}</p><CategoryMatrix categories={question.categories} items={question.items} value={answer} labels={t} disabled={disabled} rowStates={partStates}
      onToggle={(itemId, categoryId, checked) => update({ ...answer, [itemId]: checked ? [...(answer[itemId] ?? []), categoryId] : (answer[itemId] ?? []).filter(id => id !== categoryId) })} /></div>;
  }
  const answer = value.answer as Record<string, string>;
  return <ImageLabelFields question={question} answer={answer} onChange={update} disabled={disabled} labels={t} partStates={partStates} />;
}
