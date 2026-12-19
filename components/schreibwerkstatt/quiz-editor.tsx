"use client";

import { useState } from "react";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { type DraftQuestion, type QuestionMedia } from "@/lib/schreibwerkstatt/domain/quiz";
import { moveItem } from "@/lib/schreibwerkstatt/domain/local-draft";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { ItemMediaSlot, QuestionMediaEditor } from "./question-media";
import { Icon } from "./icon";
import { AutoTextarea } from "./auto-textarea";
import { FreeTextAssessmentInfo } from "./free-text-assessment-info";
import { ExtendedQuestionEditor } from "./extended-question-editor";
import { EditorHelp } from "./editor-help";

type Labels = Dictionary["workshop"]["quiz"];
const numbered = (text: string, index: number) => text.replace("{number}", String(index + 1));

type ClozeQuestion = Extract<DraftQuestion, { type: "cloze" }>;

function ClozeQuestionEditor({ question, update, labels, caseSensitiveLabel }: {
  question: ClozeQuestion; update: (question: ClozeQuestion) => void; labels: Labels["cloze"]; caseSensitiveLabel: string;
}) {
  const [distractorsText, setDistractorsText] = useState(() => (question.distractors ?? []).join("; "));
  const textMode = question.inputMode === "text";
  return <>
    <div className="cloze-editor-options">
      <label className="field-label"><span>{labels.modeLabel}</span>
        <select aria-label={labels.modeLabel} value={question.inputMode ?? "bank"} onChange={(event) => {
          const next = { ...question };
          if (event.target.value === "text") next.inputMode = "text";
          else delete next.inputMode;
          update(next);
        }}>
          <option value="bank">{labels.modeBank}</option>
          <option value="text">{labels.modeText}</option>
        </select>
      </label>
      {textMode && <label className="checkbox-label quiz-compact-check"><input type="checkbox" checked={question.caseSensitive !== false} onChange={(event) => {
        const next = { ...question };
        if (event.target.checked) delete next.caseSensitive;
        else next.caseSensitive = false;
        update(next);
      }} /><span>{caseSensitiveLabel}</span></label>}
    </div>
    <label className="field-label">{labels.text}<AutoTextarea aria-label={labels.text} rows={4} maxLength={12000} value={question.text} placeholder={textMode ? labels.typeExample : labels.example} onChange={(event) => update({ ...question, text: event.target.value })} /></label>
    {!textMode && <label className="field-label">{labels.distractors}<AutoTextarea aria-label={labels.distractors} rows={1} maxLength={4000} value={distractorsText} placeholder={labels.distractorsPlaceholder} onChange={(event) => {
      const value = event.target.value;
      setDistractorsText(value);
      const distractors = value.split(/[;\r\n]+/).map((item) => item.trim()).filter(Boolean).slice(0, 10);
      const next = { ...question };
      if (distractors.length) next.distractors = distractors;
      else delete next.distractors;
      update(next);
    }} /></label>}
  </>;
}

export function QuestionFields({ question, update, labels }: { question: DraftQuestion; update: (question: DraftQuestion) => void; labels: Labels }) {
  const hint = question.type === "cloze" ? labels.cloze.authorHint
    : question.type === "singleChoice" || question.type === "multipleChoice" ? labels.choiceHint
    : question.type === "match" ? labels.matchHint : question.type === "sort" ? labels.sortHint
    : question.type === "numeric" ? labels.formats.toleranceHint
    : question.type === "shortAnswer" ? labels.formats.shortAnswerAuthorHint
    : question.type === "trueFalse" ? labels.formats.trueFalseAuthorHint
    : question.type === "errorCorrection" ? question.requireCorrection ? labels.formats.correctionAuthorHint : labels.formats.markErrorsAuthorHint
    : question.type === "categorize" ? labels.formats.categoryAuthorHint
    : question.type === "imageLabel" ? labels.formats.imageAuthorHint
    : question.type === "imageHotspot" ? labels.formats.hotspotAuthorHint : "";
  const promptLabel = question.type === "imageHotspot" ? labels.formats.hotspotOptionalPrompt : labels.prompt;
  return <div className="quiz-question-fields" id={`quiz-question-${question.id}`} role="group" aria-label={labels.edit}>
      <div className="editor-field-with-help"><label className="field-label"><span>{promptLabel}</span><AutoTextarea aria-label={promptLabel} value={question.prompt} maxLength={4000} rows={2} onChange={(event) => update({ ...question, prompt: event.target.value })} /></label><EditorHelp title={labels.types[question.type]}>{hint && <p>{hint}</p>}<p>{labels.hintAuthorNote}</p><p>{labels.explanationHint}</p></EditorHelp></div>
      <QuestionMediaEditor media={question.media} onChange={(media) => update({ ...question, media })} showPreview={question.type !== "imageLabel" && question.type !== "imageHotspot"} />
      <ExtendedQuestionEditor key={question.id} question={question} update={update} labels={labels} />
      {question.type === "cloze" && <ClozeQuestionEditor key={question.id} question={question} update={update} labels={labels.cloze} caseSensitiveLabel={labels.formats.caseSensitive} />}
      {(question.type === "singleChoice" || question.type === "multipleChoice") && <>
        {question.options.map((option, index) => {
          const updateOption = (patch: { text?: string; media?: QuestionMedia }) => update({
            ...question,
            options: question.options.map((item) => {
              if (item.id !== option.id) return item;
              const next = { ...item, ...patch };
              if (!patch.media) delete next.media;
              return next;
            }),
          });
          const optionLabel = numbered(labels.option, index);
          return <div className="quiz-option-row" key={option.id}>
            <div className="quiz-option-editor">
              {option.media ? <div className="field-label"><span>{optionLabel}</span><ItemMediaSlot media={option.media} label={optionLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => updateOption({ text: "", media })} onRemoveMedia={() => updateOption({ media: undefined })} /></div> : <>
                <label className="field-label"><span>{optionLabel}</span><AutoTextarea aria-label={optionLabel} maxLength={1000} value={option.text} onChange={(event) => update({ ...question, options: question.options.map((item) => item.id === option.id ? { ...item, text: event.target.value } : item) })} /></label>
                <ItemMediaSlot label={optionLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => updateOption({ text: "", media })} onRemoveMedia={() => updateOption({ media: undefined })} />
              </>}
              <label className="checkbox-label"><input type={question.type === "singleChoice" ? "radio" : "checkbox"} aria-label={numbered(labels.correctOption, index)} name={`correct-${question.id}`} checked={question.correctOptionIds.includes(option.id)} onChange={(event) => update({ ...question, correctOptionIds: question.type === "singleChoice" ? [option.id] : event.target.checked ? [...question.correctOptionIds, option.id] : question.correctOptionIds.filter((id) => id !== option.id) })} /><span>{labels.correctShort}</span></label>
              <button type="button" className="quiz-remove-item" aria-label={numbered(labels.removeOption, index)} title={numbered(labels.removeOption, index)} disabled={question.options.length <= 2} onClick={() => update({ ...question, options: question.options.filter((item) => item.id !== option.id), correctOptionIds: question.correctOptionIds.filter((id) => id !== option.id) })}><Icon name="close" /></button>
            </div>
          </div>;
        })}
        <div className="quiz-option-actions">
          <button type="button" className="text-button" disabled={question.options.length >= 9} onClick={() => update({ ...question, options: [...question.options, { id: randomId(), text: "" }] })}>{labels.addOption}</button>
          <label className="checkbox-label quiz-compact-check"><input type="checkbox" checked={Boolean(question.shuffleOptions)} onChange={(event) => {
            const next = { ...question };
            if (event.target.checked) next.shuffleOptions = true;
            else delete next.shuffleOptions;
            update(next);
          }} /><span>{labels.shuffleOptions}</span></label>
        </div>
      </>}
      {question.type === "match" && <>
        <div className="quiz-pair-header" aria-hidden="true"><span>{labels.pairLeftHeader}</span><span>{labels.pairRightHeader}</span><span /></div>
        {question.pairs.map((pair, index) => {
          const setPairSide = (side: "left" | "right", text: string, media?: QuestionMedia) => update({
            ...question,
            pairs: question.pairs.map((item) => {
              if (item.id !== pair.id) return item;
              const mediaKey = side === "left" ? "leftMedia" : "rightMedia";
              const next = { ...item, [side]: text };
              if (media) next[mediaKey] = media;
              else delete next[mediaKey];
              return next;
            }),
          });
          const leftLabel = numbered(labels.pairLeft, index), rightLabel = numbered(labels.pairRight, index);
          return <div className="quiz-pair-row" key={pair.id}>
            <div className="quiz-pair-editor">
              <div className="quiz-pair-cell">
                {pair.leftMedia ? <ItemMediaSlot media={pair.leftMedia} label={leftLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => setPairSide("left", "", media)} onRemoveMedia={() => setPairSide("left", "", undefined)} /> : <>
                  <label className="field-label"><span className="sr-only">{leftLabel}</span><AutoTextarea rows={1} aria-label={leftLabel} placeholder={leftLabel} maxLength={1000} value={pair.left} onChange={(event) => update({ ...question, pairs: question.pairs.map((item) => item.id === pair.id ? { ...item, left: event.target.value } : item) })} /></label>
                  <ItemMediaSlot label={leftLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => setPairSide("left", "", media)} onRemoveMedia={() => setPairSide("left", "", undefined)} />
                </>}
              </div>
              <div className="quiz-pair-cell">
                {pair.rightMedia ? <ItemMediaSlot media={pair.rightMedia} label={rightLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => setPairSide("right", "", media)} onRemoveMedia={() => setPairSide("right", "", undefined)} /> : <>
                  <label className="field-label"><span className="sr-only">{rightLabel}</span><AutoTextarea rows={1} aria-label={rightLabel} placeholder={rightLabel} maxLength={1000} value={pair.right} onChange={(event) => update({ ...question, pairs: question.pairs.map((item) => item.id === pair.id ? { ...item, right: event.target.value } : item) })} /></label>
                  <ItemMediaSlot label={rightLabel} uploadLabel={labels.itemMedia.upload} removeLabel={labels.itemMedia.remove} onSelectMedia={(media) => setPairSide("right", "", media)} onRemoveMedia={() => setPairSide("right", "", undefined)} />
                </>}
              </div>
              <button type="button" className="quiz-remove-item" aria-label={numbered(labels.removePair, index)} title={numbered(labels.removePair, index)} disabled={question.pairs.length <= 2} onClick={() => update({ ...question, pairs: question.pairs.filter((item) => item.id !== pair.id) })}><Icon name="close" /></button>
            </div>
          </div>;
        })}
        <button type="button" className="text-button" disabled={question.pairs.length >= 9} onClick={() => update({ ...question, pairs: [...question.pairs, { id: randomId(), left: "", right: "" }] })}>{labels.addPair}</button>
      </>}
      {question.type === "sort" && <>{question.items.map((item, index) => <div className="quiz-sort-editor" key={item.id}>
        <label className="field-label">{numbered(labels.item, index)}<AutoTextarea aria-label={numbered(labels.item, index)} maxLength={1000} value={item.text} onChange={(event) => update({ ...question, items: question.items.map((entry) => entry.id === item.id ? { ...entry, text: event.target.value } : entry) })} /></label>
        <div className="quiz-row-actions quiz-question-actions"><button type="button" disabled={index === 0} title={labels.up} aria-label={labels.moveItemUp.replace("{item}", item.text || numbered(labels.item, index))} onClick={() => update({ ...question, items: moveItem(question.items, item.id, -1) })}><Icon name="chevron" className="rotate-up" /></button><button type="button" disabled={index === question.items.length - 1} title={labels.down} aria-label={labels.moveItemDown.replace("{item}", item.text || numbered(labels.item, index))} onClick={() => update({ ...question, items: moveItem(question.items, item.id, 1) })}><Icon name="chevron" className="rotate-down" /></button><button type="button" title={numbered(labels.removeItem, index)} aria-label={numbered(labels.removeItem, index)} disabled={question.items.length <= 2} onClick={() => update({ ...question, items: question.items.filter((entry) => entry.id !== item.id) })}><Icon name="close" /></button></div>
      </div>)}<button type="button" className="text-button" disabled={question.items.length >= 9} onClick={() => update({ ...question, items: [...question.items, { id: randomId(), text: "" }] })}>{labels.addItem}</button></>}
      {question.type === "freeText" && <><FreeTextAssessmentInfo mode="author" labels={labels} /><label className="field-label">{labels.sampleAnswer}<AutoTextarea aria-label={labels.sampleAnswer} rows={3} maxLength={8000} value={question.sampleAnswer} onChange={(event) => update({ ...question, sampleAnswer: event.target.value })} /></label><label className="field-label">{labels.criteria}<AutoTextarea aria-label={labels.criteria} rows={2} maxLength={4000} value={question.criteria} onChange={(event) => update({ ...question, criteria: event.target.value })} /></label></>}
      <label className="field-label">{labels.hint}<AutoTextarea aria-label={labels.hint} rows={1} maxLength={2000} placeholder={labels.hintPlaceholder} value={question.hint ?? ""} onChange={(event) => {
        const next = { ...question };
        if (event.target.value) next.hint = event.target.value;
        else delete next.hint;
        update(next);
      }} /></label>
      <label className="field-label">{labels.explanation}<AutoTextarea aria-label={labels.explanation} rows={1} maxLength={4000} value={question.explanation} onChange={(event) => update({ ...question, explanation: event.target.value })} /></label>
    </div>;
}
