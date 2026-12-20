"use client";

import { useState } from "react";
import { createLessonInput, isLessonInputReady, type LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { createDraftQuestion, duplicateDraftQuestion, isQuestionReady, questionSummaryPrompt, questionTypes, type QuestionType } from "@/lib/schreibwerkstatt/domain/quiz";
import type { DraftLesson } from "@/lib/schreibwerkstatt/domain/local-draft";
import { entryKey, lessonEntries, withLessonEntries, type LessonEntry } from "@/lib/schreibwerkstatt/domain/lesson-sequence";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { ContentTypePicker } from "./content-type-picker";
import { LessonInputFields } from "./lesson-input-editor";
import { QuestionFields } from "./quiz-editor";
import { Icon } from "./icon";
import { useConfirm } from "./confirmation-overlay";

export function LessonContentEditor({ lesson, onChange, labels, mediaLabels, onInvalid }: {
  lesson: DraftLesson; onChange: (lesson: DraftLesson) => void; labels: Dictionary["workshop"]; mediaLabels: Dictionary["media"]; onInvalid: () => void;
}) {
  const confirm = useConfirm();
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const entries = lessonEntries(lesson);
  const [selected, setSelected] = useState<string | null>(() => entries.length === 1 && entries[0].kind === "input" && !isLessonInputReady(entries[0].value) ? entryKey(entries[0]) : null);
  const save = (next: LessonEntry[]) => onChange(withLessonEntries(lesson, next));
  function update(next: LessonEntry) { save(entries.map((entry) => entryKey(entry) === entryKey(next) ? next : entry)); }
  function add(type: LessonInput["type"] | QuestionType) {
    const entry: LessonEntry = questionTypes.includes(type as QuestionType)
      ? (() => { const value = createDraftQuestion(type as QuestionType); return { kind: "question", id: value.id, value }; })()
      : (() => { const value = createLessonInput(type as LessonInput["type"]); return { kind: "input", id: value.id, value }; })();
    if ((entry.kind === "input" ? lesson.blocks.length : lesson.questions.length) >= 100) return;
    save([...entries, entry]); setSelected(entryKey(entry));
  }
  function move(index: number, direction: -1 | 1) {
    const next = [...entries]; const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]]; save(next);
  }
  function duplicate(index: number) {
    const entry = entries[index];
    if (entry?.kind !== "question" || lesson.questions.length >= 100) return;
    const value = duplicateDraftQuestion(entry.value);
    const copy: LessonEntry = { kind: "question", id: value.id, value };
    const next = [...entries];
    next.splice(index + 1, 0, copy);
    save(next);
    setSelected(entryKey(copy));
  }
  const choices = [
    ...Object.entries(labels.inputs.types).map(([value, label]) => ({ value: value as LessonInput["type"] | QuestionType, label, group: ui.groupInfo, disabled: lesson.blocks.length >= 100 })),
    ...questionTypes.map((value) => ({ value: value as LessonInput["type"] | QuestionType, label: labels.quiz.types[value], group: ui.groupQuestions, disabled: lesson.questions.length >= 100 })),
  ];
  return <section className="lesson-content-editor" aria-label={labels.content.title}>
    <div className="input-section-heading"><h3>{labels.content.title}</h3><div className="editor-heading-actions"><ContentTypePicker label={labels.content.add} prompt={labels.content.choose} cancel={labels.cancelAdd} choices={choices} disabled={lesson.blocks.length >= 100 && lesson.questions.length >= 100} onSelect={add} triggerClassName="button button-add-block" /></div></div>
    {!entries.length && <p className="draft-empty">{labels.content.empty}</p>}
    <ol className="quiz-question-list input-block-list lesson-content-list">{entries.map((entry, index) => {
      const key = entryKey(entry); const open = selected === key;
      const type = entry.kind === "input" ? labels.inputs.types[entry.value.type] : entry.value.type === "cloze" && entry.value.inputMode === "text" ? labels.quiz.cloze.typeTitle : labels.quiz.types[entry.value.type];
      const title = entry.kind === "input" ? entry.value.title || type : entry.value.prompt || (entry.value.type === "imageHotspot" ? entry.value.areas.find((area) => area.prompt.trim())?.prompt.trim() : questionSummaryPrompt(entry.value, "")) || labels.quiz.untitled;
      const ready = entry.kind === "input" ? isLessonInputReady(entry.value) : isQuestionReady(entry.value);
      return <li key={key} data-kind={entry.kind}>
        <div className="quiz-question-header">
          <button type="button" className="quiz-question-select" aria-expanded={open} aria-controls={entry.kind === "input" ? `input-${entry.id}` : `quiz-question-${entry.id}`} onClick={() => setSelected(open ? null : key)}><Icon name="chevron" className={open ? "rotate-down" : undefined} /><span><span>{index + 1}. {title}</span><small>{type}{entry.kind === "question" && entry.value.type === "freeText" && <> · {labels.quiz.assessment.title}</>}{!ready && <> · <span className="quiz-incomplete-label">{labels.quiz.incomplete}</span></>}</small></span></button>
          <div className="quiz-row-actions quiz-question-actions">
            {entry.kind === "question" && <button type="button" disabled={lesson.questions.length >= 100} aria-label={`${labels.quiz.duplicate}: ${title}`} title={labels.quiz.duplicate} onClick={() => duplicate(index)}><Icon name="copy" /></button>}
            <button type="button" disabled={index === 0} aria-label={`${labels.moveUp}: ${title}`} title={labels.moveUp} onClick={() => move(index, -1)}><Icon name="chevron" className="rotate-up" /></button>
            <button type="button" disabled={index === entries.length - 1} aria-label={`${labels.moveDown}: ${title}`} title={labels.moveDown} onClick={() => move(index, 1)}><Icon name="chevron" className="rotate-down" /></button>
            <button type="button" aria-label={`${labels.content.remove}: ${title}`} title={labels.content.remove} onClick={async () => { if (await confirm(labels.content.confirmRemove, { title: ui.removeElementTitle, confirmLabel: ui.removeConfirm })) save(entries.filter((item) => entryKey(item) !== key)); }}><Icon name="close" /></button>
          </div>
        </div>
        {open && (entry.kind === "input" ? <LessonInputFields block={entry.value} onChange={(value) => update({ ...entry, value })} labels={labels} mediaLabels={mediaLabels} onInvalid={onInvalid} /> : <QuestionFields question={entry.value} update={(value) => update({ ...entry, value })} labels={labels.quiz} />)}
      </li>;
    })}</ol>
  </section>;
}
