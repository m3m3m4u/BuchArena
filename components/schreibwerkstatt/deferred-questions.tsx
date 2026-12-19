"use client";

import type { ReactNode } from "react";
import { questionSummaryPrompt } from "@/lib/schreibwerkstatt/domain/quiz";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText } from "./latex-text";

type QuestionSummary = { id: string; prompt: string; areas?: readonly { prompt: string }[]; prompts?: readonly { prompt: string }[] };

export function DeferredQuestions({ questions, paused, disabled, onResume, renderReport }: { questions: QuestionSummary[]; paused: boolean; disabled?: boolean; onResume: () => void; renderReport?: (question: QuestionSummary) => ReactNode }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.skipAndDeferred;
  if (!questions.length) return null;
  return <section className="quiz-notice deferred-questions" aria-label={t.deferredAria}>
    <p role="status"><strong>{questions.length === 1 ? t.deferredOne : t.deferredMany.replace("{count}", String(questions.length))}</strong></p>
    <p>{t.deferredNote}</p>
    <details open={paused}><summary>{renderReport ? t.deferredViewAndReport : t.deferredView}</summary><ul>{questions.map(question => <li key={question.id}><p><LatexText>{questionSummaryPrompt(question)}</LatexText></p>{renderReport?.(question)}</li>)}</ul></details>
    {paused && <button type="button" className="button button-secondary" disabled={disabled} onClick={onResume}>{t.deferredRetry}</button>}
  </section>;
}
