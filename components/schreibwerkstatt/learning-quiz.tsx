"use client";

import { DeferredQuestions } from "./deferred-questions";
import { SkipQuestion, SkippedQuestions } from "./skip-question";
import { useEffect, useRef, useState } from "react";
import type { LearningAnswer, LearningQuestion, LearningQuiz as Quiz, QuizCommand } from "@/lib/schreibwerkstatt/domain/learning-quiz";
import { MoveFields } from "./move-fields";
import { ClozeFields } from "./cloze-fields";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { QuestionMediaView } from "./question-media";
import { useQuestionImagePrefetch } from "./use-image-prefetch";
import { QuizInfo } from "./quiz-info";
import { StudyJump } from "./study-jump";
import { FreeTextAssessmentInfo } from "./free-text-assessment-info";
import { LatexText } from "./latex-text";
import { isElementVisible } from "@/lib/schreibwerkstatt/element-visibility";
import { ExtendedAnswerFields, formatAnswerState, isFormatQuestion, type FormatAnswerState } from "./extended-answer-fields";
import { ChoiceOptionsList, ItemExternalMediaGate, QuestionHint, useGrantedExternalHosts } from "./quiz-card-content";

type Labels = Dictionary["workshop"]["quiz"];
type LearningLabels = Dictionary["learning"]["quiz"];
export function LearningQuiz({ quiz, labels, learningLabels, disabled, grading, aiError, onAction, contentId, hasInformation = true, feedbackContext }: {
  quiz: Quiz; labels: Labels; learningLabels: LearningLabels; disabled: boolean; grading: boolean; aiError: string; onAction: (command: QuizCommand) => Promise<void>; contentId: string; hasInformation?: boolean; feedbackContext?: { courseId: string; title: string; lessonId: string; lessonTitle: string };
}) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).platformUi.learningAndPreview;
  const pending = useRef(false);
  async function act(command: QuizCommand) {
    if (disabled || pending.current) return;
    pending.current = true;
    try { await onAction(command); } finally { pending.current = false; }
  }
  const question = quiz.items.find((question) => question.id === quiz.state.active[0]);
  const upcoming = quiz.state.phase === "complete" || quiz.state.phase === "deferred" ? [] : quiz.state.active.slice(0, 2);
  useQuestionImagePrefetch(upcoming.flatMap(id => quiz.items.filter(item => item.id === id)));
  const attempts = Object.values(quiz.answers).reduce((count, answer) => count + answer.attempts, 0);
  return <section className="quiz-preview learning-quiz study-question" id={`${contentId}-quiz`} tabIndex={-1} aria-label={learningLabels.title}>
    <div className="quiz-header"><span>{labels.progress.replace("{passed}", String(quiz.state.passed.length)).replace("{total}", String(quiz.items.length))}</span><QuizInfo><p>{learningLabels.note}</p>{quiz.review.weakIds.length > 0 && <p>{learningLabels.weakNote.replace("{count}", String(quiz.review.weakIds.length))}</p>}{quiz.review.nextDueAt && <p>{learningLabels.nextReview.replace("{date}", new Date(quiz.review.nextDueAt).toLocaleDateString(formatLocale(locale)))}</p>}<p>{learningLabels.results.replace("{correct}", String(quiz.state.passed.length)).replace("{total}", String(quiz.items.length)).replace("{mistakes}", String(quiz.state.mistakes.length)).replace("{attempts}", String(attempts))}</p><p>{labels.round.replace("{number}", String(quiz.state.round))}</p>{!!quiz.state.repeat.length && <p>{quiz.state.repeat.length === 1 ? labels.repeatCountOne : labels.repeatCount.replace("{count}", String(quiz.state.repeat.length))}</p>}<p>{labels.keyboardHint}</p></QuizInfo></div>
    <DeferredQuestions questions={quiz.items.filter(item => quiz.state.deferred?.includes(item.id))} paused={quiz.state.phase === "deferred"} disabled={disabled} onResume={() => void act({ action: "resumeDeferred" })} />
    <SkippedQuestions questions={quiz.items.filter(item => quiz.state.skipped?.includes(item.id))} />
    {quiz.reset && <p className="quiz-notice" role="status">{learningLabels.reset}</p>}
    {quiz.state.phase === "complete" ? <div className="quiz-complete"><h3>{quiz.state.skipped?.length ? ui.skippedCompleteTitle : labels.complete}</h3><p>{quiz.state.skipped?.length ? ui.skippedCompleteNote : learningLabels.complete}</p><button type="button" className="button button-secondary" disabled={disabled} onClick={() => void act({ action: "restart" })}>{labels.restart}</button></div> : quiz.state.phase !== "deferred" && question && <div className="quiz-session">
      <LearningQuestionAttempt key={`${question.id}-${quiz.state.round}`} question={question} quiz={quiz} labels={labels} learningLabels={learningLabels} disabled={disabled} grading={grading} aiError={aiError} onAction={act} contentId={contentId} hasInformation={hasInformation} preview={!feedbackContext} />
    </div>}
    {quiz.state.phase === "complete" && <div className="quiz-feedback-actions">{quiz.review.weakIds.length > 0 && <button className="button button-secondary" type="button" disabled={disabled} onClick={() => void act({ action: "review", scope: "weak" })}>{learningLabels.reviewWeak}</button>}{quiz.review.dueIds.length > 0 && <button className="button button-secondary" type="button" disabled={disabled} onClick={() => void act({ action: "review", scope: "due" })}>{learningLabels.reviewDue}</button>}</div>}
  </section>;
}

function LearningQuestionAttempt({ question, quiz, labels, learningLabels, disabled, grading, aiError, onAction, contentId, hasInformation = true, preview }: {
  question: LearningQuestion; quiz: Quiz; labels: Labels; learningLabels: LearningLabels; disabled: boolean; grading: boolean; aiError: string; onAction: (command: QuizCommand) => Promise<void>; contentId: string; hasInformation?: boolean; preview: boolean;
}) {
  const attempt = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!isElementVisible(attempt.current)) return;
    attempt.current?.focus({ preventScroll: true });
    attempt.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  const previous = quiz.answers[question.id];
  const saved = previous?.round === quiz.state.round ? previous.answer : undefined;
  const savedStrings = Array.isArray(saved) && saved.every((item): item is string => typeof item === "string") ? saved : undefined;
  const [choiceOptions] = useState(() => question.type === "singleChoice" || question.type === "multipleChoice" ? question.options : []);
  const [formatAnswer, setFormatAnswer] = useState<FormatAnswerState>(() => isFormatQuestion(question) ? formatAnswerState(question, saved) : { answer: [], complete: false });
  const [selected, setSelected] = useState<string[]>(() => savedStrings ?? []);
  const multiFreeText = question.type === "freeText" && Boolean(question.subQuestions?.length);
  const clozeItems = question.type === "cloze" && question.items?.length ? (() => {
    let offset = 0;
    return question.items.map((entry) => {
      const count = entry.segments.length - 1;
      const start = offset;
      offset += count;
      return { ...entry, offset: start, count };
    });
  })() : null;
  const totalClozeSlots = clozeItems ? clozeItems.reduce((sum, entry) => sum + entry.count, 0) : 0;
  const [clozeAnswer, setClozeAnswer] = useState<string[]>(() =>
    question.type === "cloze"
      ? (savedStrings ?? (clozeItems ? Array.from({ length: totalClozeSlots }, () => "") : []))
      : [],
  );
  const [matchOrder, setMatchOrder] = useState(() => question.type === "match" ? (saved && typeof saved === "object" && !Array.isArray(saved) && question.left.every((item) => question.right.some((right) => right.id === saved[item.id])) ? question.left.map((item) => question.right.find((right) => right.id === saved[item.id])!) : question.right) : []);
  const matches = question.type === "match" ? Object.fromEntries(question.left.map((item, index) => [item.id, matchOrder[index]?.id])) : {};
  const externalHosts = useGrantedExternalHosts(
    question.type === "singleChoice" || question.type === "multipleChoice"
      ? choiceOptions.map((option) => option.media)
      : question.type === "match"
        ? [...question.left.map((item) => item.media), ...matchOrder.map((item) => item.media)]
        : [],
  );
  const [text, setText] = useState(() => typeof saved === "string" ? saved : quiz.retryHelp?.previousAnswer ?? "");
  const [subTexts, setSubTexts] = useState<Record<string, string>>(() => {
    if (!multiFreeText || question.type !== "freeText") return {};
    const savedRecord = saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, string> : undefined;
    const retryRecord = quiz.retryHelp?.previousAnswers;
    return Object.fromEntries(question.subQuestions!.map((sub) => [sub.id, savedRecord?.[sub.id] ?? retryRecord?.[sub.id] ?? ""]));
  });
  const [order, setOrder] = useState(() => question.type === "sort" ? (Array.isArray(saved) ? saved.flatMap((id) => question.items.filter((item) => item.id === id)) : question.items) : []);
  const feedback = quiz.state.result;
  const compare = question.type === "freeText" && previous?.round === quiz.state.round && previous.grade === "ungraded";
  const assessment = previous?.round === quiz.state.round ? previous.assessment : undefined;
  const revisable = !preview && compare && assessment?.verdict === "uncertain";
  const locked = disabled || Boolean(feedback) || (compare && !revisable);
  const clozeCount = clozeItems ? totalClozeSlots : question.type === "cloze" ? question.segments.length - 1 : 0;
  const canSubmit = isFormatQuestion(question)
    ? formatAnswer.complete
    : question.type === "cloze"
      ? clozeCount > 0 && clozeAnswer.length === clozeCount && clozeAnswer.every((word) => Boolean(word?.trim()))
      : question.type === "freeText"
        ? multiFreeText
          ? question.subQuestions!.every((sub) => Boolean(subTexts[sub.id]?.trim()))
          : Boolean(text.trim())
        : question.type === "match"
          ? question.left.every((item) => Boolean(matches[item.id])) && new Set(Object.values(matches)).size === question.left.length
          : question.type === "sort"
            ? order.length === question.items.length
            : selected.length > 0;
  function choose(id: string) {
    if (locked) return;
    setSelected((selected) => question.type === "singleChoice" ? [id] : selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }
  function check() {
    if (locked || !canSubmit) return;
    const answer: LearningAnswer = isFormatQuestion(question)
      ? formatAnswer.answer
      : question.type === "cloze"
        ? clozeAnswer
        : question.type === "freeText"
          ? (multiFreeText ? subTexts : text)
          : question.type === "match"
            ? matches
            : question.type === "sort"
              ? order.map((item) => item.id)
              : selected;
    void onAction({ action: "answer", questionId: question.id, answer });
  }
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (!isElementVisible(attempt.current)) return;
      const target = event.target;
      if (disabled || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || !(target instanceof HTMLElement) || target.closest('input, textarea, select, dialog, .study-information, [contenteditable="true"]')) return;
      if (target.closest("a, button") && !target.closest(".quiz-options")) return;
      if (feedback && event.code === "Space") { event.preventDefault(); void onAction({ action: "next" }); }
      else if (!locked && event.key === "Enter") { event.preventDefault(); check(); }
      else if (!locked && (question.type === "singleChoice" || question.type === "multipleChoice") && /^[1-9]$/.test(event.key)) {
        const option = choiceOptions[Number(event.key) - 1];
        if (option) { event.preventDefault(); choose(option.id); }
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  });
  const parts = feedback ? quiz.feedback?.parts : undefined;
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
    <p className="small-label">{typeLabel}</p>{!hideTopHeading && <h3><LatexText>{question.prompt}</LatexText></h3>}
    {question.type !== "imageLabel" && question.type !== "imageHotspot" && <QuestionMediaView media={question.media} />}
    {!feedback && !compare && <QuestionHint key={question.id} hint={question.hint} showLabel={labels.showHint} hideLabel={labels.hideHint} />}
    {question.type === "freeText" && <FreeTextAssessmentInfo mode={preview ? "preview" : "ai"} labels={labels} />}
    {question.type === "freeText" && quiz.retryHelp && <FreeTextRetryHelp help={quiz.retryHelp} labels={labels} learningLabels={learningLabels} id={`${contentId}-${question.id}-retry`} />}
    {isFormatQuestion(question) && <ExtendedAnswerFields question={question} value={formatAnswer} onChange={setFormatAnswer} disabled={locked} labels={labels} partStates={parts?.states} revealedHotspots={feedback ? quiz.feedback?.hotspotAreas : undefined} />}
    <ItemExternalMediaGate hosts={externalHosts.pendingHosts} onGrant={externalHosts.grantHost} />
    <fieldset className="quiz-answer-fields" disabled={locked} aria-label={question.prompt.trim() || typeLabel}>
      {(question.type === "singleChoice" || question.type === "multipleChoice") && <ChoiceOptionsList options={choiceOptions} selected={selected} onChoose={choose} partStates={parts?.states} optionLabelTemplate={labels.option} itemMediaLabels={labels.itemMedia} isMediaAllowed={externalHosts.isAllowed} />}
      {question.type === "match" && <MoveFields left={question.left} items={matchOrder} disabled={locked} onChange={setMatchOrder} rowStates={parts?.states} allowExternalMedia={externalHosts.isAllowed} itemLabels={labels.itemMedia} />}
      {question.type === "sort" && <MoveFields items={order} disabled={locked} onChange={setOrder} rowStates={parts?.states} />}
      {question.type === "cloze" && (clozeItems ? clozeItems.map((entry, index) => <div className="quiz-subquestion" key={entry.id}>
        {entry.prompt.trim() && <p className="quiz-subquestion-prompt">{index + 1}. <LatexText>{entry.prompt}</LatexText></p>}
        <ClozeFields key={entry.id} segments={entry.segments} words={entry.words} initialAnswer={savedStrings?.slice(entry.offset, entry.offset + entry.count)} disabled={locked} onChange={(slice) => setClozeAnswer((current) => {
          const next = current.length === totalClozeSlots ? [...current] : Array.from({ length: totalClozeSlots }, () => "");
          for (let i = 0; i < entry.count; i++) next[entry.offset + i] = slice[i] ?? "";
          return next;
        })} labels={labels.cloze} inputMode={question.inputMode} slotStates={clozeSlotStatesFor(entry.offset, entry.count)} />
      </div>) : <ClozeFields segments={question.segments} words={question.words} initialAnswer={savedStrings} disabled={locked} onChange={setClozeAnswer} labels={labels.cloze} inputMode={question.inputMode} slotStates={parts?.states} />)}
      {question.type === "freeText" && (multiFreeText ? question.subQuestions!.map((sub, index) => <div className="quiz-subquestion" key={sub.id}>
        <label className="field-label"><span>{index + 1}. <LatexText>{sub.prompt}</LatexText></span><textarea aria-label={`${index + 1}. ${sub.prompt}`} rows={4} maxLength={8000} value={subTexts[sub.id] ?? ""} onChange={(event) => setSubTexts((current) => ({ ...current, [sub.id]: event.target.value }))} /></label>
      </div>) : <label className="field-label">{labels.yourAnswer}<textarea aria-label={labels.yourAnswer} rows={5} maxLength={8000} value={text} onChange={(event) => setText(event.target.value)} /></label>)}
    </fieldset>
    <div className="quiz-action-row">
    {!feedback && (!compare || revisable) && <button type="submit" className="button button-primary" disabled={disabled || !canSubmit}>{question.type === "freeText" ? quiz.aiAvailable ? learningLabels.aiCheck : labels.compare : labels.check}</button>}
    {question.type === "freeText" && !preview && !feedback && <p className="small-label">{learningLabels.freeTextNote}</p>}
    {grading && <p role="status">{learningLabels.aiPending}</p>}
    {aiError && <p className="form-error" role="alert">{aiError}</p>}
    {assessment && <div className="quiz-feedback ai-assessment"><h4>{learningLabels.aiTitle}</h4><p className="preserve-lines"><LatexText>{assessment.feedback}</LatexText></p>{assessment.strengths.length > 0 && <><h4>{learningLabels.aiStrengths}</h4><ul>{assessment.strengths.map((text, index) => <li key={index}><LatexText>{text}</LatexText></li>)}</ul></>}{assessment.improvements.length > 0 && <><h4>{learningLabels.aiImprovements}</h4><ul>{assessment.improvements.map((text, index) => <li key={index}><LatexText>{text}</LatexText></li>)}</ul></>}{assessment.verdict === "uncertain" && <p>{learningLabels.aiUncertain}</p>}</div>}
    {compare && !revisable && !feedback && quiz.aiAvailable && !grading && <button type="button" className="button button-secondary" disabled={disabled} onClick={() => void onAction({ action: "aiGrade", questionId: question.id })}>{aiError || assessment ? learningLabels.aiRetry : learningLabels.aiResume}</button>}
    {preview && compare && !feedback && <div className="quiz-feedback" role="status"><p className="small-label">{learningLabels.manual}</p>{quiz.feedback?.subQuestions?.length ? quiz.feedback.subQuestions.map((sub, index) => <div className="quiz-subquestion" key={sub.id}><h4>{index + 1}. <LatexText>{sub.prompt}</LatexText></h4><p className="small-label">{labels.sampleAnswer}</p><p className="preserve-lines"><LatexText>{sub.sampleAnswer}</LatexText></p>{sub.criteria.trim() && <><p className="small-label">{labels.criteria}</p><p className="preserve-lines"><LatexText>{sub.criteria}</LatexText></p></>}</div>) : <><h4>{labels.sampleAnswer}</h4><p className="preserve-lines"><LatexText>{quiz.feedback?.sampleAnswer}</LatexText></p><h4>{labels.criteria}</h4><p className="preserve-lines"><LatexText>{quiz.feedback?.criteria}</LatexText></p></>}<div className="quiz-feedback-actions"><button type="button" className="button button-primary" disabled={disabled} onClick={() => void onAction({ action: "selfAssess", questionId: question.id, correct: true })}>{learningLabels.selfCorrect}</button><button type="button" className="button button-secondary" disabled={disabled} onClick={() => void onAction({ action: "selfAssess", questionId: question.id, correct: false })}>{learningLabels.selfIncorrect}</button></div></div>}
    {!feedback && <SkipQuestion disabled={disabled} preview={preview} onConfirm={problem => onAction({ action: "skip", questionId: question.id, ...problem })} />}
    {!feedback && hasInformation && <StudyJump targetId={contentId}>{labels.backToContent}</StudyJump>}
    </div>
    {feedback && <div className="quiz-feedback" role="status"><h4>{feedback === "correct" ? labels.correct : labels.incorrect}</h4>{feedback === "incorrect" && parts && parts.totalCount > 1 && <p className="quiz-part-summary">{labels.partSummary.replace("{correct}", String(parts.correctCount)).replace("{total}", String(parts.totalCount))}</p>}{feedback === "incorrect" && <p>{labels.repeatNote}</p>}{quiz.feedback?.solution && <p className="preserve-lines">{labels.sampleAnswer}: <LatexText>{quiz.feedback.solution}</LatexText></p>}{quiz.feedback?.explanation.trim() && <p className="preserve-lines"><LatexText>{quiz.feedback.explanation}</LatexText></p>}<div className="quiz-feedback-actions"><button type="button" className="button button-primary" disabled={disabled} onClick={() => void onAction({ action: "next" })}>{labels.next}</button>{hasInformation && <StudyJump targetId={contentId}>{labels.backToContent}</StudyJump>}</div></div>}
  </form>;
}

function FreeTextRetryHelp({ help, labels, learningLabels, id }: {
  help: NonNullable<Quiz["retryHelp"]>; labels: Labels; learningLabels: LearningLabels; id: string;
}) {
  const t = learningLabels.retryHelp;
  const solution = help.sampleAnswer !== undefined || Boolean(help.subQuestions?.some((sub) => sub.sampleAnswer !== undefined));
  const criteria = help.criteria.split(/\r?\n/).map((line) => line.trim().replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, "")).filter(Boolean);
  return <section className="free-text-retry-help" aria-labelledby={id}>
    <p className="small-label">{t.attempt.replace("{number}", String(help.attempt))}</p>
    <h4 id={id}>{solution ? t.solutionTitle : t.guidedTitle}</h4>
    <p>{solution ? t.solutionIntro : t.guidedIntro}</p>
    <h5>{t.previousAnswer}</h5>
    {help.subQuestions?.length ? help.subQuestions.map((sub, index) => <div className="quiz-subquestion" key={sub.id}>
      <p className="quiz-subquestion-prompt">{index + 1}. <LatexText>{sub.prompt}</LatexText></p>
      <p className="preserve-lines"><LatexText>{help.previousAnswers?.[sub.id] ?? ""}</LatexText></p>
      {sub.criteria.trim() && <><h5>{t.checklist}</h5><p className="preserve-lines"><LatexText>{sub.criteria}</LatexText></p></>}
      {sub.sampleAnswer !== undefined && <><h5>{labels.sampleAnswer}</h5><p className="preserve-lines"><LatexText>{sub.sampleAnswer}</LatexText></p></>}
    </div>) : <>
      <p className="preserve-lines"><LatexText>{help.previousAnswer}</LatexText></p>
    </>}
    {help.assessment && <>
      <h5>{t.previousFeedback}</h5>
      <p className="preserve-lines"><LatexText>{help.assessment.feedback}</LatexText></p>
      {help.assessment.improvements.length > 0 && <ul>{help.assessment.improvements.map((text, index) => <li key={index}><LatexText>{text}</LatexText></li>)}</ul>}
    </>}
    {!help.subQuestions?.length && <>
      <h5>{t.checklist}</h5>
      <ul>{criteria.map((text, index) => <li key={index}><LatexText>{text}</LatexText></li>)}</ul>
      {solution && <>
        <h5>{labels.sampleAnswer}</h5>
        <p className="preserve-lines"><LatexText>{help.sampleAnswer}</LatexText></p>
        {help.explanation?.trim() && <p className="preserve-lines"><LatexText>{help.explanation}</LatexText></p>}
        <ol><li>{t.stepCompare}</li><li>{t.stepRewrite}</li><li>{t.stepCheck}</li></ol>
      </>}
    </>}
    {help.subQuestions?.length && solution && <>
      {help.explanation?.trim() && <p className="preserve-lines"><LatexText>{help.explanation}</LatexText></p>}
      <ol><li>{t.stepCompare}</li><li>{t.stepRewrite}</li><li>{t.stepCheck}</li></ol>
    </>}
  </section>;
}
