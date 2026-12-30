"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { extractRichTextMediaIds } from "@/lib/schreibwerkstatt/domain/rich-text";
import type { LessonReference } from "@/lib/schreibwerkstatt/domain/lesson-sequence";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { useImagePrefetch } from "./use-image-prefetch";

function resolveCurrentBlocks(blocks: LessonInput[], sequence: LessonReference[], activeQuestionId: string | undefined, complete: boolean): LessonInput[] {
  const activeIndex = complete ? sequence.length : sequence.findIndex((entry) => entry.kind === "question" && entry.id === activeQuestionId);
  const preceding = sequence.slice(0, Math.max(0, activeIndex));
  const previousQuestion = preceding.findLastIndex((entry) => entry.kind === "question");
  const fresh = preceding.slice(previousQuestion + 1).filter((entry) => entry.kind === "input");
  const end = preceding.findLastIndex((entry) => entry.kind === "input");
  const start = preceding.slice(0, end).findLastIndex((entry) => entry.kind === "question") + 1;
  const context = fresh.length ? fresh : end < 0 ? [] : preceding.slice(start, end + 1).filter((entry) => entry.kind === "input");
  return context.flatMap((entry) => blocks.filter((block) => block.id === entry.id));
}

/** Show one input or the active question, keeping the quiz mounted between views. */
export function OrderedLessonStudy({ blocks, sequence, activeQuestionId, complete, answered, contentId, initialBlockId, renderBlocks, renderQuiz, onContentComplete, onFinishContent }: {
  blocks: LessonInput[]; sequence: LessonReference[]; activeQuestionId?: string; complete: boolean; answered: boolean; contentId: string; initialBlockId?: string;
  renderBlocks: (blocks: LessonInput[]) => ReactNode; renderQuiz: (hasInformation: boolean) => ReactNode; onContentComplete?: (complete: boolean) => void; onFinishContent?: () => void;
}) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).workshop.overview.editorUi;
  const information = useRef<HTMLDivElement>(null);
  const quiz = useRef<HTMLDivElement>(null);
  const [read, setRead] = useState<string[]>([]);
  const [position, setPosition] = useState(() => {
    if (!initialBlockId) return 0;
    const initialBlocks = resolveCurrentBlocks(blocks, sequence, activeQuestionId, complete);
    const found = initialBlocks.findIndex((block) => block.id === initialBlockId);
    return found >= 0 ? found : 0;
  });
  const [reviewing, setReviewing] = useState(false);
  const activeIndex = complete ? sequence.length : sequence.findIndex((entry) => entry.kind === "question" && entry.id === activeQuestionId);
  const preceding = sequence.slice(0, Math.max(0, activeIndex));
  const previousQuestion = preceding.findLastIndex((entry) => entry.kind === "question");
  const fresh = preceding.slice(previousQuestion + 1).filter((entry) => entry.kind === "input");
  const currentBlocks = resolveCurrentBlocks(blocks, sequence, activeQuestionId, complete);
  const key = complete ? "complete" : activeQuestionId ?? "complete";
  const needsRead = (complete || !answered) && fresh.length > 0 && !read.includes(key);
  const showingInput = currentBlocks.length > 0 && (needsRead || reviewing);
  const currentPosition = Math.min(position, currentBlocks.length - 1);
  const nextEntry = sequence[activeIndex + 1];
  const nextBlock = showingInput ? currentBlocks[currentPosition + 1] : nextEntry?.kind === "input" ? blocks.find(block => block.id === nextEntry.id) : undefined;
  const prefetchSources = nextBlock?.type === "image" && nextBlock.mediaId
    ? [`/api/schreibwerkstatt/media/${nextBlock.mediaId}`]
    : nextBlock?.type === "richText"
      ? extractRichTextMediaIds(nextBlock.document).slice(0, 2).map(id => `/api/schreibwerkstatt/media/${id}`)
      : [];
  useImagePrefetch(prefetchSources, "(max-width: 46rem) calc(100vw - 2.5rem), 800px", 1200, 800);
  useEffect(() => { onContentComplete?.(!needsRead); }, [needsRead, onContentComplete]);
  function advance() {
    if (currentPosition < currentBlocks.length - 1) { setPosition(currentPosition + 1); return; }
    const firstFinish = complete && !read.includes(key);
    setRead((previous) => previous.includes(key) ? previous : [...previous, key]); setReviewing(false); setPosition(0);
    if (firstFinish) onFinishContent?.();
    requestAnimationFrame(() => quiz.current?.querySelector<HTMLElement>(".quiz-attempt")?.focus());
  }
  return <div className="ordered-lesson-study" onClickCapture={(event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a.study-jump");
    if (link?.getAttribute("href") === `#${contentId}` && currentBlocks.length) {
      event.preventDefault(); event.stopPropagation(); setPosition(0); setReviewing(true); requestAnimationFrame(() => information.current?.focus());
    }
  }}>
    <div ref={information} className="study-information" id={contentId} hidden={!showingInput} tabIndex={-1}>
      {showingInput && renderBlocks([currentBlocks[currentPosition]])}
      <div className="study-return">
        {currentPosition > 0 && <button className="button button-secondary" type="button" onClick={() => setPosition(currentPosition - 1)}>{ui.studyBack}</button>}
        <button className="button button-primary" type="button" onClick={advance}>{currentPosition < currentBlocks.length - 1 ? ui.studyNext : complete ? ui.studyFinishContent : ui.studyContinueToQuestion}</button>
      </div>
    </div>
    <div ref={quiz} hidden={showingInput}>{renderQuiz(currentBlocks.length > 0)}</div>
  </div>;
}
