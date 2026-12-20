"use client";

import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { emptyDraft, localDraftSchema, parseLocalDraft, moveItem, type DraftLesson, type LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { type SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { LessonContentEditor } from "./lesson-content-editor";
import { DraftPreview } from "./draft-preview";
import { Icon } from "./icon";
import { CloudDraftControls } from "./cloud-draft-controls";
import { draftDocumentId, getLinkSnapshot, writeDraftLink } from "@/lib/schreibwerkstatt/local-draft-link";
import type { CoverAuthor } from "./generated-course-cover";
import { DRAFT_MAX_BYTES } from "@/lib/schreibwerkstatt/domain/draft-limits";
import { parseCourseImport } from "@/lib/schreibwerkstatt/domain/course-import";
import { checkpointDraft } from "@/lib/schreibwerkstatt/draft-history";
import { DraftRecovery } from "./draft-recovery";
import { useConfirm } from "./confirmation-overlay";
import { CourseEvaluationEditor } from "./course-evaluation-editor";
import { CourseDetailsEditor } from "./course-details-editor";
import { DraftGlossaryEditor } from "./draft-glossary-editor";
import { WorkshopFaq } from "./workshop-faq";
import { entryKey, lessonSequence } from "@/lib/schreibwerkstatt/domain/lesson-sequence";
import { getTabSnapshot as getSnapshot, setTabSnapshot as writeSnapshot, draftEvent } from "@/lib/schreibwerkstatt/draft-session";
import { EditorHelp } from "./editor-help";

function subscribe(onChange: () => void) {
  window.addEventListener(draftEvent, onChange);
  return () => window.removeEventListener(draftEvent, onChange);
}
/** Preserve the previous local work before assigning a fresh draft identity. */
export async function startNewDraft(language: SupportedLocale = "de") {
  const snapshot = getSnapshot();
  if (snapshot && !parseLocalDraft(snapshot)) throw new Error("INVALID_LOCAL_DRAFT");
  await checkpointDraft(snapshot, true);
  // Write before changing the identity so blocked storage cannot detach the old draft.
  if (!writeSnapshot(JSON.stringify({ ...emptyDraft, language }))) {
    writeSnapshot(snapshot);
    throw new Error("STORAGE_UNAVAILABLE");
  }
  writeDraftLink(null);
}
function download(value: string, filename: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
function newLesson(): DraftLesson {
  return { id: randomId(), title: "", blocks: [], isPreview: false, questions: [] };
}

type Labels = Dictionary["workshop"];
function SortButtons({ name, index, length, onMove, labels }: {
  name: string; index: number; length: number; onMove: (direction: -1 | 1) => void; labels: Labels;
}) {
  return <div className="sort-buttons">
    <button type="button" aria-label={`${labels.moveUp}: ${name}`} title={labels.moveUp} disabled={index === 0} onClick={() => onMove(-1)}><Icon name="chevron" className="rotate-up" /></button>
    <button type="button" aria-label={`${labels.moveDown}: ${name}`} title={labels.moveDown} disabled={index === length - 1} onClick={() => onMove(1)}><Icon name="chevron" className="rotate-down" /></button>
  </div>;
}

export function DraftWorkshop({ labels, playerLabels, accountLabels, mediaLabels }: { labels: Labels; playerLabels: Dictionary["player"]; accountLabels: Dictionary["account"]; mediaLabels: Dictionary["media"] }) {
  const confirm = useConfirm();
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const parsed = useMemo(() => parseLocalDraft(snapshot), [snapshot]);
  const draft = parsed ?? { ...emptyDraft, language: locale };
  const invalidStored = snapshot !== "" && parsed === null;
  const [error, setError] = useState("");
  const [notStored, setNotStored] = useState(false);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [coverAuthor, setCoverAuthor] = useState<CoverAuthor>();
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  const [isLessonExpanded, setIsLessonExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editorPanelRef = useRef<HTMLElement>(null);
  const lessonSectionRef = useRef<HTMLDetailsElement>(null);
  const selectedLesson = draft.lessons.find((lesson) => lesson.id === selectedLessonId) ?? draft.lessons[0];

  function save(next: LocalDraft) {
    const validated = localDraftSchema.safeParse(next);
    if (!validated.success) { setError(validated.error.issues.some((issue) => issue.message === "draft_too_large") ? labels.tooLarge : labels.invalidImport); return false; }
    if (!draftDocumentId(getLinkSnapshot())) writeDraftLink(null);
    const structure = (value: LocalDraft) => value.lessons.flatMap((lesson) => [lesson.id, ...lessonSequence(lesson).map(entryKey)]).join();
    void checkpointDraft(snapshot, structure(draft) !== structure(validated.data)).catch(() => setError(labels.history.failed));
    setNotStored(!writeSnapshot(JSON.stringify(validated.data)));
    setError("");
    return true;
  }
  function updateLesson(patch: Partial<DraftLesson>) {
    if (!selectedLesson) return;
    save({ ...draft, lessons: draft.lessons.map((lesson) => lesson.id === selectedLesson.id ? { ...lesson, ...patch } : lesson) });
  }
  function addLesson() {
    const lesson = { ...newLesson(), isPreview: draft.lessons.length === 0 };
    save({ ...draft, lessons: [...draft.lessons, lesson] });
    setSelectedLessonId(lesson.id);
    setIsLessonExpanded(true);
  }
  function selectLesson(id: string) {
    if (lessonSectionRef.current) lessonSectionRef.current.open = true;
    setSelectedLessonId(id);
    setIsLessonExpanded(true);
    if (view === "edit") requestAnimationFrame(() => editorPanelRef.current?.scrollIntoView({ block: "start" }));
  }
  async function importDraft(file?: File) {
    if (!file) return;
    try {
      if (file.size > DRAFT_MAX_BYTES) { setError(labels.tooLarge); return; }
      const next = parseCourseImport(await file.text());
      if (!next) { setError(labels.invalidImport); return; }
      if (snapshot && !await confirm(labels.confirmImport, { title: ui.replaceDraftTitle, confirmLabel: ui.replaceDraftConfirm })) return;
      if (!save(next)) return;
      writeDraftLink(null);
      setSelectedLessonId(null);
      setIsLessonExpanded(false);
    } catch { setError(labels.invalidImport); }
    finally { if (inputRef.current) inputRef.current.value = ""; }
  }

  return <>
    <div className="workshop-view-switch" role="group" aria-label={labels.viewLabel}>
      <button type="button" aria-pressed={view === "edit"} onClick={() => setView("edit")}>{labels.editView}</button>
      <button type="button" aria-pressed={view === "preview"} disabled={invalidStored} onClick={() => { setView("preview"); window.scrollTo({ top: 0, behavior: "instant" }); }}>{labels.previewView}</button>
    </div>
    {invalidStored && <div className="draft-recovery" role="alert"><p>{labels.invalidStored}</p><div className="draft-recovery-actions"><button type="button" className="button button-primary" onClick={() => { writeSnapshot(JSON.stringify({ ...emptyDraft, language: locale })); writeDraftLink(null); setSelectedLessonId(null); setIsLessonExpanded(false); setError(""); }}>{labels.reset}</button><button type="button" className="button button-secondary" onClick={() => inputRef.current?.click()}>{labels.import}</button><button type="button" className="button button-secondary" onClick={() => download(snapshot, labels.recoverFilename, "text/plain")}>{labels.recover}</button></div></div>}
    <div className={`workshop-layout${view === "preview" ? " is-preview" : ""}`}>
      {view === "preview" ? <DraftPreview draft={draft} lessonId={selectedLesson?.id} selectLesson={setSelectedLessonId} labels={labels} playerLabels={playerLabels} /> :
      <fieldset className="draft-editor" disabled={invalidStored} aria-label={labels.editView}>
        <details className="draft-section workshop-editor-section">
          <summary><Icon name="chevron" /><h2>{labels.sections.course}</h2></summary>
          <div className="workshop-editor-section-body course-details-editor">
        
          <CourseDetailsEditor draft={draft} onChange={save} labels={labels} mediaLabels={mediaLabels} author={coverAuthor} />
          </div>
        </details>
        <details className="draft-section workshop-editor-section" ref={lessonSectionRef}>
          <summary><Icon name="chevron" /><h2>{labels.sections.lessons}</h2></summary>
          <div className="workshop-editor-section-body">
          <div className="editor-heading-actions"><button type="button" className="button button-add-lesson" onClick={addLesson} disabled={draft.lessons.length >= 4000}>{labels.addLesson}</button></div>
          {!draft.lessons.length && <p className="draft-empty">{labels.emptyLessons}</p>}
            <ul className="editor-lesson-list">
              {draft.lessons.map((lesson, lessonIndex) => <li key={lesson.id} className={selectedLesson?.id === lesson.id && isLessonExpanded ? "is-editing" : ""}>
                <button type="button" className="lesson-select" aria-expanded={selectedLesson?.id === lesson.id && isLessonExpanded} aria-controls={`lesson-editor-${lesson.id}`} onClick={() => { setSelectedLessonId(lesson.id); setIsLessonExpanded(selectedLesson?.id !== lesson.id || !isLessonExpanded); }}><Icon name="chevron" className={selectedLesson?.id === lesson.id && isLessonExpanded ? "rotate-down" : undefined} /><span><span>{lessonIndex + 1}. {lesson.title || labels.untitledLesson}</span><small>{labels.elementCount.replace("{count}", String(lesson.blocks.length + lesson.questions.length))}{lesson.isPreview && <> · {labels.previewShort}</>}</small></span></button>
                <SortButtons name={lesson.title || labels.untitledLesson} index={lessonIndex} length={draft.lessons.length} onMove={(direction) => save({ ...draft, lessons: moveItem(draft.lessons, lesson.id, direction) })} labels={labels} />
                <button type="button" className="editor-remove lesson-remove" title={labels.removeLesson} aria-label={`${labels.removeLesson}: ${lesson.title || labels.untitledLesson}`} onClick={async () => { if (await confirm(labels.confirmDelete, { title: ui.removeLessonTitle, confirmLabel: ui.removeConfirm })) save({ ...draft, lessons: draft.lessons.filter((item) => item.id !== lesson.id) }); }}><Icon name="close" /></button>
                {selectedLesson?.id === lesson.id && isLessonExpanded && <section className="selected-lesson-editor" id={`lesson-editor-${lesson.id}`} aria-label={labels.currentLesson} ref={editorPanelRef}>
                  <p className="small-label">{labels.currentLesson}</p>
                  <label className="field-label">{labels.lessonTitle}<input maxLength={200} value={selectedLesson.title} placeholder={labels.lessonPlaceholder} onChange={(event) => updateLesson({ title: event.target.value })} /></label>
                  <label className="checkbox-label"><input type="checkbox" checked={selectedLesson.isPreview} onChange={(event) => updateLesson({ isPreview: event.target.checked })} /><span>{labels.previewLabel}</span></label>
                  <LessonContentEditor key={selectedLesson.id} lesson={selectedLesson} onChange={updateLesson} labels={labels} mediaLabels={mediaLabels} onInvalid={() => setError(labels.contentTooLarge)} />
                </section>}
              </li>)}
            </ul>
          </div>
        </details>
        <details className="draft-section workshop-editor-section">
          <summary><Icon name="chevron" /><h2>{labels.sections.feedback}</h2></summary>
          <div className="workshop-editor-section-body"><CourseEvaluationEditor value={draft.feedbackForm} onChange={feedbackForm => save({ ...draft, feedbackForm })} /></div>
        </details>
        <DraftGlossaryEditor draft={draft} onChange={save} labels={labels} />
        <WorkshopFaq />
      </fieldset>}
      {view === "edit" && <aside className="draft-outline">
        <p className="small-label">{labels.outlineLabel}</p><h2>{draft.title || labels.untitledCourse}</h2>
        <ol role="list">{draft.lessons.map((lesson) => {
          const title = lesson.title.replace(/^\s*\d+[.)]\s+/, "") || labels.untitledLesson;
          return <li key={lesson.id}><button className="outline-lesson" type="button" aria-current={selectedLesson?.id === lesson.id ? "true" : undefined} onClick={() => selectLesson(lesson.id)}>{title}</button>{lesson.isPreview && <span className="lesson-status">{labels.previewShort}</span>}</li>;
        })}</ol>
        {!invalidStored && notStored && <p className="form-error" role="alert">{labels.notStored}</p>}{error && <p className="form-error" role="alert">{error}</p>}
        <CloudDraftControls draft={draft} disabled={invalidStored} labels={accountLabels} onCreatorChange={setCoverAuthor} onReplace={(draft) => { save(draft); setSelectedLessonId(null); setIsLessonExpanded(false); }}>
          <DraftRecovery snapshot={snapshot} labels={labels.history} onRestore={(draft) => { save(draft); setSelectedLessonId(null); setIsLessonExpanded(false); }} />
          <button type="button" className="text-button" disabled={invalidStored} onClick={() => download(JSON.stringify(draft), labels.filename)}>{labels.export}</button>
          <button type="button" className="text-button" onClick={() => inputRef.current?.click()}>{labels.import}</button>
          <input ref={inputRef} type="file" accept=".json,.jsonc,application/json" hidden aria-label={labels.import} onChange={(event) => void importDraft(event.target.files?.[0])} />
        </CloudDraftControls>
        <p style={{ marginTop: "0.75rem" }}>
          <a className="underlined-link" href="/schreibwerkstatt/beispielkurs" target="_blank" rel="noopener noreferrer">
            Beispielkurs (alle Formate) ↗
          </a>
        </p>
      </aside>}
    </div>
  </>;
}
