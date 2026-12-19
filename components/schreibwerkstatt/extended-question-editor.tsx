"use client";

import { useState } from "react";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import type { DraftQuestion } from "@/lib/schreibwerkstatt/domain/quiz";
import { parseNumericAnswer } from "@/lib/schreibwerkstatt/domain/question-formats";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { AutoTextarea } from "./auto-textarea";
import { MarkedQuestionImage } from "./marked-question-image";
import { HotspotQuestionImage } from "./hotspot-question-image";
import { CategoryQuestionEditor } from "./category-question-editor";
import { TrueFalseQuestionEditor } from "./true-false-matrix";
import { Icon } from "./icon";

export function ExtendedQuestionEditor({ question, update, labels }: { question: DraftQuestion; update: (question: DraftQuestion) => void; labels: Dictionary["workshop"]["quiz"] }) {
  const t = labels.formats;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [aliases, setAliases] = useState(() => question.type === "numeric" ? question.unitAliases.join("\n") : "");
  const [alternativesText, setAlternativesText] = useState(() => question.type === "shortAnswer" ? question.alternatives.join("; ") : "");
  if (question.type === "numeric") {
    const range = question.mode === "range";
    return <div className="extended-question-editor">
      <div className="numeric-editor-grid">
        <label className="field-label">{t.numericMode}
          <select aria-label={t.numericMode} value={range ? "range" : "exact"} onChange={event => {
            if (event.target.value === "range") {
              update({ ...question, mode: "range", min: question.min ?? question.answer ?? null, max: question.max ?? question.answer ?? null });
            } else {
              const next = { ...question };
              delete next.mode;
              update(next);
            }
          }}>
            <option value="exact">{t.numericExact}</option>
            <option value="range">{t.numericRange}</option>
          </select>
        </label>
        {range ? <>
          <label className="field-label">{t.numericMin}<input type="number" step="any" value={question.min ?? ""} onChange={event => update({ ...question, min: event.target.value === "" ? null : parseNumericAnswer(event.target.value) })} /></label>
          <label className="field-label">{t.numericMax}<input type="number" step="any" value={question.max ?? ""} onChange={event => update({ ...question, max: event.target.value === "" ? null : parseNumericAnswer(event.target.value) })} /></label>
        </> : <>
          <label className="field-label">{t.expectedNumber}<input type="number" step="any" value={question.answer ?? ""} onChange={event => update({ ...question, answer: event.target.value === "" ? null : parseNumericAnswer(event.target.value) })} /></label>
          <label className="field-label">{t.tolerance}<input type="number" step="any" min={0} value={question.tolerance} onChange={event => { const tolerance = parseNumericAnswer(event.target.value); if (tolerance !== null && tolerance >= 0) update({ ...question, tolerance }); }} /></label>
        </>}
        <label className="field-label">{t.expectedUnit}<input value={question.unit} maxLength={40} onChange={event => update({ ...question, unit: event.target.value })} /></label>
      </div>
      <label className="field-label">{t.unitAliases}<AutoTextarea value={aliases} rows={1} maxLength={410} onChange={event => { setAliases(event.target.value); update({ ...question, unitAliases: event.target.value.split(/\r?\n/).filter(value => value.trim()).slice(0, 10).map(value => value.slice(0, 40)) }); }} /></label>
    </div>;
  }
  if (question.type === "shortAnswer") return <div className="extended-question-editor">
    <div className="short-answer-editor-row">
      <label className="field-label">{t.shortAnswerCorrect}<input value={question.answer} maxLength={1000} onChange={event => update({ ...question, answer: event.target.value })} /></label>
      <label className="checkbox-label quiz-compact-check"><input type="checkbox" checked={question.caseSensitive} onChange={event => update({ ...question, caseSensitive: event.target.checked })} />{t.caseSensitive}</label>
    </div>
    <label className="field-label">{t.shortAnswerAlternatives}<AutoTextarea value={alternativesText} rows={1} maxLength={4000} placeholder={t.shortAnswerAlternativesPlaceholder} onChange={event => {
      const value = event.target.value;
      setAlternativesText(value);
      update({ ...question, alternatives: value.split(/[;\r\n]+/).map(item => item.trim()).filter(Boolean).slice(0, 10) });
    }} /></label>
  </div>;
  if (question.type === "trueFalse") return <TrueFalseQuestionEditor question={question} update={update} labels={t} />;
  if (question.type === "imageHotspot") return <div className="extended-question-editor">
    <HotspotQuestionImage
      media={question.media}
      areas={question.areas}
      labels={t}
      onAreasChange={areas => update({ ...question, areas })}
    />
  </div>;
  if (question.type === "errorCorrection") return <div className="extended-question-editor">
    <label className="field-label">{t.correctionTask}<select value={question.requireCorrection ? "correct" : "mark"} onChange={event => update({ ...question, requireCorrection: event.target.value === "correct" })}><option value="mark">{t.markErrorsOnly}</option><option value="correct">{t.markAndCorrectErrors}</option></select></label>
    <label className="checkbox-label"><input type="checkbox" checked={question.showErrorCount} onChange={event => update({ ...question, showErrorCount: event.target.checked })} />{t.showErrorCount}</label>
    <label className="field-label">{t.correctionText}<AutoTextarea aria-label={t.correctionText} value={question.text} maxLength={12000} rows={4} placeholder={question.requireCorrection ? "She [[go|goes]] to school." : "She [[go]] to school."} onChange={event => update({ ...question, text: event.target.value })} /></label>
    {question.requireCorrection && <label className="checkbox-label"><input type="checkbox" checked={question.caseSensitive} onChange={event => update({ ...question, caseSensitive: event.target.checked })} />{t.caseSensitive}</label>}
  </div>;
  if (question.type === "categorize") return <CategoryQuestionEditor question={question} update={update} labels={t} />;
  if (question.type !== "imageLabel") return null;
  const active = question.markers.find(marker => marker.id === selectedId)?.id ?? question.markers[0]?.id;
  return <div className="extended-question-editor">
    <MarkedQuestionImage media={question.media} markers={question.markers} selectedId={active} onMarkerClick={setSelectedId} markerName={(_id, index) => t.moveMarker.replace("{number}", String(index + 1))} onMarkerMove={(id, x, y) => { setSelectedId(id); update({ ...question, markers: question.markers.map(marker => marker.id === id ? { ...marker, x, y } : marker) }); }} onPlace={(x, y) => update({ ...question, markers: question.markers.map(marker => marker.id === active ? { ...marker, x, y } : marker) })} />
    {question.markers.map((marker, index) => <div className={`marker-editor-row${active === marker.id ? " is-active" : ""}`} key={marker.id}>
      <span className="marker-editor-badge" aria-hidden="true">{index + 1}</span>
      <input value={marker.label} aria-label={t.label} placeholder={t.marker.replace("{number}", String(index + 1))} maxLength={1000} onFocus={() => setSelectedId(marker.id)} onChange={event => update({ ...question, markers: question.markers.map(value => value.id === marker.id ? { ...value, label: event.target.value } : value) })} />
      <button type="button" className="quiz-remove-item" disabled={question.markers.length <= 1} aria-label={t.removeMarker.replace("{number}", String(index + 1))} title={t.removeMarker.replace("{number}", String(index + 1))} onClick={() => update({ ...question, markers: question.markers.filter(value => value.id !== marker.id) })}><Icon name="close" /></button>
    </div>)}
    <button type="button" className="text-button" disabled={question.markers.length >= 9} onClick={() => { const id = randomId(); setSelectedId(id); update({ ...question, markers: [...question.markers, { id, x: 50, y: 50, label: "" }] }); }}>{t.addMarker}</button>
  </div>;
}
