"use client";

import { DeferredQuestions } from "./deferred-questions";
import { SkipQuestion, SkippedQuestions } from "./skip-question";
import { useEffect, useRef, useState } from "react";
import { advanceQuiz, skipQuiz, resumeDeferredQuiz, clozeParts, gradeAnswer, isQuestionReady, questionFeedbackParts, questionReadinessIssues, shuffled, startQuiz, submitQuiz, type DraftQuestion, type QuizState } from "@/lib/schreibwerkstatt/domain/quiz";
import { ClozeFields } from "./cloze-fields";
import { MoveFields } from "./move-fields";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { QuestionMediaView } from "./question-media";
import { useQuestionImagePrefetch } from "./use-image-prefetch";
import { QuizInfo } from "./quiz-info";
import { StudyJump } from "./study-jump";
import { FreeTextAssessmentInfo } from "./free-text-assessment-info";
import { LatexText } from "./latex-text";
import { isElementVisible } from "@/lib/schreibwerkstatt/element-visibility";
import { extendedLearningQuestion } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import { extendedSolution, isExtendedQuestion } from "@/lib/schreibwerkstatt/domain/question-formats";
import { ExtendedAnswerFields, formatAnswerState, type FormatAnswerState } from "./extended-answer-fields";
import { ChoiceOptionsList, ItemExternalMediaGate, QuestionHint, useGrantedExternalHosts } from "./quiz-card-content";

type Labels = Dictionary["workshop"]["quiz"];
export type PreviewQuizSession = { started: boolean; state: QuizState };

export function QuizPreview({ questions, labels, contentId, initialSession, onSessionChange, hasInformation = true }: { questions: DraftQuestion[]; labels: Labels; contentId: string; hasInformation?: boolean; initialSession?: PreviewQuizSession; onSessionChange?: (session: PreviewQuizSession) => void }) {
  if (!questions.length) return null;
  const ready = questions.filter(isQuestionReady);
  return <section className="quiz-preview study-question" id={`${contentId}-quiz`} tabIndex={-1} aria-label={labels.previewTitle}>
    {ready.length < questions.length && <p className="quiz-notice">{questions.length - ready.length === 1 ? labels.unreadyCountOne : labels.unreadyCount.replace("{count}", String(questions.length - ready.length))}</p>}
    <QuizSession key={JSON.stringify(questions)} questions={questions} labels={labels} contentId={contentId} hasInformation={hasInformation} initialSession={initialSession} onSessionChange={onSessionChange} />
  </section>;
}

function QuizSession({ questions, labels, contentId, initialSession, onSessionChange, hasInformation = true }: { questions: DraftQuestion[]; labels: Labels; contentId: string; hasInformation?: boolean; initialSession?: PreviewQuizSession; onSessionChange?: (session: PreviewQuizSession) => void }) {
  const locale = ("de" as const);
  const skipUi = getDictionary(locale).feedbackUi.skipAndDeferred;
  const [state, setState] = useState<QuizState>(() => initialSession?.state ?? startQuiz(questions.map((question) => question.id)));
  const question = questions.find((question) => question.id === state.active[0]);
  const upcoming = state.phase === "complete" || state.phase === "deferred" ? [] : state.active.slice(0, 2);
  useQuestionImagePrefetch(upcoming.flatMap(id => questions.filter(item => item.id === id)));
  useEffect(() => { onSessionChange?.({ started: true, state }); }, [onSessionChange, state]);
  const skipped = <SkippedQuestions questions={questions.filter(item => state.skipped?.includes(item.id))} />;
  if (state.phase === "complete") return <>{skipped}<div className="quiz-complete" role="status"><h3>{state.skipped?.length ? skipUi.previewSkippedCompleteTitle : state.passed.length === questions.length ? labels.complete : labels.previewComplete}</h3><p>{state.skipped?.length ? skipUi.previewSkippedCompleteNote : state.passed.length === questions.length ? labels.completeNote : labels.previewIncompleteComplete}</p><button type="button" className="button button-secondary" onClick={() => setState(startQuiz(questions.map((question) => question.id)))}>{labels.restart}</button></div></>;
  if (state.phase === "deferred") return <DeferredQuestions questions={questions.filter(item => state.deferred?.includes(item.id))} paused onResume={() => setState(resumeDeferredQuiz(state))} />;
  if (!question) return null;
  return <div className="quiz-session">
    {skipped}
    <DeferredQuestions questions={questions.filter(item => state.deferred?.includes(item.id))} paused={false} onResume={() => setState(resumeDeferredQuiz(state))} />
    <div className="quiz-header quiz-progress" aria-live="polite"><span>{labels.progress.replace("{passed}", String(state.passed.length)).replace("{total}", String(questions.length))}</span><QuizInfo><p>{labels.round.replace("{number}", String(state.round))}</p>{!!state.repeat.length && <p>{state.repeat.length === 1 ? labels.repeatCountOne : labels.repeatCount.replace("{count}", String(state.repeat.length))}</p>}<p>{labels.keyboardHint}</p></QuizInfo></div>
    <QuestionAttempt key={`${question.id}-${state.round}`} question={question} labels={labels} feedback={state.result} onGrade={(correct) => setState((state) => submitQuiz(state, correct))} onNext={() => setState((state) => advanceQuiz(state))} onDefer={() => setState(state => skipQuiz(state))} onSkip={() => setState((state) => advanceQuiz({ ...state, phase: "feedback" }))} contentId={contentId} hasInformation={hasInformation} />
  </div>;
}

function QuestionAttempt({ question, labels, feedback, onGrade, onNext, onSkip, onDefer, contentId, hasInformation = true }: {
  question: DraftQuestion; labels: Labels; feedback: QuizState["result"]; onGrade: (correct: boolean) => void; onNext: () => void; onSkip: () => void; onDefer: () => void; contentId: string; hasInformation?: boolean;
}) {
  const issues = questionReadinessIssues(question);
  const ready = issues.length === 0;
  // Missing descriptive metadata must not prevent authors from trying the connections.
  const canTryImage = (question.type === "imageLabel" || (question.type === "imageHotspot" && question.areas.length > 0)) && issues.every(issue => issue === "prompt" || issue === "imageAlt" || issue === "imageHotspots");
  const attempt = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!isElementVisible(attempt.current)) return;
    attempt.current?.focus({ preventScroll: true });
    attempt.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  const [choiceOptions] = useState(() => question.type === "singleChoice" || question.type === "multipleChoice"
    ? (question.shuffleOptions ? (() => {
      const next = shuffled(question.options);
      return question.options.length === 2 && next[0]?.id === question.options[0]?.id ? [next[1], next[0]] : next;
    })() : question.options)
    : []);
  const [selected, setSelected] = useState<string[]>([]);
  const [submittedAnswer, setSubmittedAnswer] = useState<unknown>(null);
  const [formatQuestion] = useState(() => extendedLearningQuestion(question));
  const [formatAnswer, setFormatAnswer] = useState<FormatAnswerState>(() => formatQuestion ? formatAnswerState(formatQuestion) : { answer: [], complete: false });
  const [clozeItems] = useState(() => {
    if (question.type !== "cloze" || !question.items?.length) return null;
    let offset = 0;
    return question.items.map((entry) => {
      const parsed = clozeParts(entry.text);
      const count = parsed.segments.length - 1;
      const start = offset;
      offset += count;
      return {
        id: entry.id,
        prompt: entry.prompt,
        segments: parsed.segments,
        words: question.inputMode !== "text" ? shuffled([...parsed.words, ...(entry.distractors ?? [])]) : [],
        offset: start,
        count,
      };
    });
  });
  const totalClozeSlots = clozeItems
    ? clozeItems.reduce((sum, entry) => sum + entry.count, 0)
    : 0;
  const [clozeAnswer, setClozeAnswer] = useState<string[]>(() =>
    clozeItems ? Array.from({ length: totalClozeSlots }, () => "") : [],
  );
  const [cloze] = useState(() => question.type === "cloze" && !question.items?.length ? clozeParts(question.text) : null);
  const [clozeWords] = useState(() => question.type === "cloze" && !question.items?.length && question.inputMode !== "text" ? shuffled([...(cloze?.words ?? []), ...(question.distractors ?? [])]) : []);
  const [matchOrder, setMatchOrder] = useState(() => question.type === "match" ? [...question.pairs.slice(1), question.pairs[0]].map((pair) => ({ id: pair.id, text: pair.right, ...(pair.rightMedia ? { media: pair.rightMedia } : {}) })) : []);
  const matches = question.type === "match" ? Object.fromEntries(question.pairs.map((pair, index) => [pair.id, matchOrder[index]?.id])) : {};
  const externalHosts = useGrantedExternalHosts(
    question.type === "singleChoice" || question.type === "multipleChoice"
      ? choiceOptions.map((option) => option.media)
      : question.type === "match"
        ? question.pairs.flatMap((pair) => [pair.leftMedia, pair.rightMedia])
        : [],
  );
  const [text, setText] = useState("");
  const [subTexts, setSubTexts] = useState<Record<string, string>>(() =>
    question.type === "freeText" && question.subQuestions?.length
      ? Object.fromEntries(question.subQuestions.map((sub) => [sub.id, ""]))
      : {},
  );
  const [compare, setCompare] = useState(false);
  const [order, setOrder] = useState(() => {
    if (question.type !== "sort") return [];
    const items = shuffled(question.items);
    return items.every((item, index) => item.id === question.items[index].id) ? [...items.slice(1), items[0]] : items;
  });
  const multiFreeText = question.type === "freeText" && Boolean(question.subQuestions?.length);
  const clozeCount = clozeItems ? totalClozeSlots : cloze ? cloze.segments.length - 1 : 0;
  const canSubmit = formatQuestion
    ? formatAnswer.complete
    : question.type === "cloze"
      ? clozeCount > 0 && clozeAnswer.length === clozeCount && clozeAnswer.every((word) => Boolean(word?.trim()))
      : question.type === "freeText"
        ? multiFreeText
          ? question.subQuestions!.every((sub) => Boolean(subTexts[sub.id]?.trim()))
          : Boolean(text.trim())
        : question.type === "match"
          ? question.pairs.every((pair) => Boolean(matches[pair.id]))
          : question.type === "sort"
            ? order.length === question.items.length
            : selected.length > 0;
  function choose(id: string) {
    if (!ready || feedback) return;
    setSelected((selected) => question.type === "singleChoice" ? [id] : selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }
  function check() {
    if (!ready || !canSubmit || feedback || compare) return;
    if (question.type === "freeText") { setCompare(true); return; }
    const answer = formatQuestion ? formatAnswer.answer : question.type === "cloze" ? clozeAnswer : question.type === "match" ? matches : question.type === "sort" ? order.map((item) => item.id) : selected;
    setSubmittedAnswer(answer);
    onGrade(gradeAnswer(question, answer) === "correct");
  }

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!isElementVisible(attempt.current)) return;
      const target = event.target;
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || !(target instanceof HTMLElement) || target.closest('input, textarea, select, dialog, .study-information, [contenteditable="true"]')) return;
      // Preserve native activation of navigation links and other controls.
      if (target.closest("a, button") && !target.closest(".quiz-options")) return;
      if (feedback && event.code === "Space") { event.preventDefault(); onNext(); }
      else if (!feedback && !compare && event.key === "Enter") { event.preventDefault(); check(); }
      else if (!feedback && (question.type === "singleChoice" || question.type === "multipleChoice") && /^[1-9]$/.test(event.key)) {
        const option = choiceOptions[Number(event.key) - 1];
        if (option) { event.preventDefault(); choose(option.id); }
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  });

  const parts = feedback ? questionFeedbackParts(question, submittedAnswer) : null;
  const typeLabel = question.type === "errorCorrection" && question.requireCorrection === false
    ? labels.formats.markErrorsOnly
    : question.type === "cloze" && question.inputMode === "text"
      ? labels.cloze.typeTitle
      : labels.types[question.type];

  const hideTopHeading = !question.prompt.trim() && (
    question.type === "imageHotspot" || multiFreeText || Boolean(clozeItems?.length)
  );
  const clozeSlotStatesFor = (offset: number, count: number) => {
    if (!parts?.states) return undefined;
    const sliced: Record<string, "correct" | "incorrect"> = {};
    for (let i = 0; i < count; i++) {
      const value = parts.states[String(offset + i)];
      if (value) sliced[String(i)] = value;
    }
    return sliced;
  };
  return <form className="quiz-attempt" ref={attempt} tabIndex={-1} onSubmit={(event) => { event.preventDefault(); check(); }}>
    <p className="small-label">{typeLabel}</p>{!hideTopHeading && <h3 tabIndex={-1}><LatexText>{question.prompt.trim() || labels.missingPrompt}</LatexText></h3>}
    {question.type !== "imageLabel" && question.type !== "imageHotspot" && <QuestionMediaView media={question.media} />}
    {!feedback && !compare && <QuestionHint key={question.id} hint={question.hint} showLabel={labels.showHint} hideLabel={labels.hideHint} />}
    {!ready && !canTryImage && <div className="quiz-notice" role="status"><p>{labels.incompletePreview}</p><ul>{issues.map((issue) => <li key={issue}>{labels.readinessIssues[issue]}</li>)}</ul></div>}
    {question.type === "freeText" && <FreeTextAssessmentInfo mode="preview" labels={labels} />}
    {formatQuestion && <ExtendedAnswerFields question={formatQuestion} value={formatAnswer} onChange={setFormatAnswer} disabled={(!ready && !canTryImage) || Boolean(feedback)} labels={labels} partStates={parts?.states} revealedHotspots={feedback && question.type === "imageHotspot" ? question.areas : undefined} />}
    {canTryImage && !ready && <div className="quiz-notice" role="note"><p>{labels.formats.imagePreviewIncomplete}</p><ul>{issues.map(issue => <li key={issue}>{labels.readinessIssues[issue]}</li>)}</ul></div>}
    <ItemExternalMediaGate hosts={externalHosts.pendingHosts} onGrant={externalHosts.grantHost} />
    <fieldset className="quiz-answer-fields" disabled={!ready || Boolean(feedback) || compare} aria-label={question.prompt.trim() || typeLabel}>
      {(question.type === "singleChoice" || question.type === "multipleChoice") && <ChoiceOptionsList options={choiceOptions} selected={selected} onChoose={choose} partStates={parts?.states} optionLabelTemplate={labels.option} itemMediaLabels={labels.itemMedia} isMediaAllowed={externalHosts.isAllowed} />}
      {question.type === "match" && <MoveFields left={question.pairs.map((pair) => ({ id: pair.id, text: pair.left, ...(pair.leftMedia ? { media: pair.leftMedia } : {}) }))} items={matchOrder} disabled={!ready || Boolean(feedback) || compare} onChange={setMatchOrder} rowStates={parts?.states} allowExternalMedia={externalHosts.isAllowed} itemLabels={labels.itemMedia} />}
      {question.type === "sort" && <MoveFields items={order} disabled={!ready || Boolean(feedback) || compare} onChange={setOrder} rowStates={parts?.states} />}
      {clozeItems && clozeItems.map((entry, index) => <div className="quiz-subquestion" key={entry.id}>
        {entry.prompt.trim() && <p className="quiz-subquestion-prompt">{index + 1}. <LatexText>{entry.prompt}</LatexText></p>}
        <ClozeFields key={entry.id} segments={entry.segments} words={entry.words} disabled={!ready || Boolean(feedback) || compare} onChange={(slice) => setClozeAnswer((current) => {
          const next = current.length === totalClozeSlots ? [...current] : Array.from({ length: totalClozeSlots }, () => "");
          for (let i = 0; i < entry.count; i++) next[entry.offset + i] = slice[i] ?? "";
          return next;
        })} labels={labels.cloze} inputMode={question.type === "cloze" ? question.inputMode : "bank"} slotStates={clozeSlotStatesFor(entry.offset, entry.count)} />
      </div>)}
      {cloze && <ClozeFields segments={cloze.segments} words={clozeWords} disabled={!ready || Boolean(feedback) || compare} onChange={setClozeAnswer} labels={labels.cloze} inputMode={question.type === "cloze" ? question.inputMode : "bank"} slotStates={parts?.states} />}
      {question.type === "freeText" && (multiFreeText ? question.subQuestions!.map((sub, index) => <div className="quiz-subquestion" key={sub.id}>
        <label className="field-label"><span>{index + 1}. <LatexText>{sub.prompt}</LatexText></span><textarea aria-label={`${index + 1}. ${sub.prompt}`} rows={4} maxLength={8000} value={subTexts[sub.id] ?? ""} onChange={(event) => setSubTexts((current) => ({ ...current, [sub.id]: event.target.value }))} /></label>
      </div>) : <label className="field-label">{labels.yourAnswer}<textarea aria-label={labels.yourAnswer} rows={5} maxLength={8000} value={text} onChange={(event) => setText(event.target.value)} /></label>)}
    </fieldset>
    <div className="quiz-action-row">
    {!feedback && !compare && <button type="submit" className="button button-primary" disabled={!ready || !canSubmit}>{question.type === "freeText" ? labels.compare : labels.check}</button>}
    {!ready && <button type="button" className="button button-secondary" onClick={onSkip}>{labels.skipIncomplete}</button>}
    {compare && question.type === "freeText" && !feedback && <div className="quiz-feedback" role="status"><p className="small-label">{labels.manual}</p>{multiFreeText ? question.subQuestions!.map((sub, index) => <div className="quiz-subquestion" key={sub.id}><h4>{index + 1}. <LatexText>{sub.prompt}</LatexText></h4><p className="small-label">{labels.sampleAnswer}</p><p className="preserve-lines"><LatexText>{sub.sampleAnswer}</LatexText></p>{sub.criteria.trim() && <><p className="small-label">{labels.criteria}</p><p className="preserve-lines"><LatexText>{sub.criteria}</LatexText></p></>}</div>) : <><h4>{labels.sampleAnswer}</h4><p className="preserve-lines"><LatexText>{question.sampleAnswer}</LatexText></p><h4>{labels.criteria}</h4><p className="preserve-lines"><LatexText>{question.criteria}</LatexText></p></>}<div className="quiz-feedback-actions"><button type="button" className="button button-primary" onClick={() => onGrade(true)}>{labels.selfCorrect}</button><button type="button" className="button button-secondary" onClick={() => onGrade(false)}>{labels.selfIncorrect}</button></div></div>}
    {!feedback && ready && <SkipQuestion preview onConfirm={onDefer} />}
    {!feedback && hasInformation && <StudyJump targetId={contentId}>{labels.backToContent}</StudyJump>}
    </div>
    {feedback && <div className="quiz-feedback" role="status"><h4>{feedback === "correct" ? labels.correct : labels.incorrect}</h4>{feedback === "incorrect" && parts && parts.totalCount > 1 && <p className="quiz-part-summary">{labels.partSummary.replace("{correct}", String(parts.correctCount)).replace("{total}", String(parts.totalCount))}</p>}{feedback === "incorrect" && <p>{labels.repeatNote}</p>}{isExtendedQuestion(question) && <p className="preserve-lines">{labels.sampleAnswer}: <LatexText>{extendedSolution(question)}</LatexText></p>}{question.explanation.trim() && <p className="preserve-lines"><LatexText>{question.explanation}</LatexText></p>}<div className="quiz-feedback-actions"><button type="button" className="button button-primary" onClick={onNext}>{labels.next}</button>{hasInformation && <StudyJump targetId={contentId}>{labels.backToContent}</StudyJump>}</div></div>}
  </form>;
}
