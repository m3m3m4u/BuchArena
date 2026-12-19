"use client";

import type { AuthorEvaluationRow } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import type { AuthorEvaluationSummary } from "@/lib/schreibwerkstatt/domain/evaluation-summary";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorDate } from "@/lib/schreibwerkstatt/author-display";
import { CourseEvaluationSummary } from "./course-evaluation-summary";

export function AuthorEvaluations({ evaluations, summary, total }: { evaluations: AuthorEvaluationRow[]; summary: AuthorEvaluationSummary[]; total: number }) {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const ui = dict.feedbackUi;
  const t = ui.authorOverview;
  const agreementLabels = dict.workshop.overview.editorUi.agreementOptions;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  return (
    <section className="evaluation-results" aria-label={t.evalResultsAria}>
      <h2>{t.evalTitle}</h2>
      <CourseEvaluationSummary groups={summary} />
      <h3>{t.evalIndividualHeading}</h3>
      <p className="muted">{t.evalIndividualNote.replace("{total}", String(total))}</p>
      {!evaluations.length ? <p>{t.evalEmpty}</p> : evaluations.map(row => (
        <article key={row.id}>
          <h3>{row.courseTitle}</h3>
          <p><strong>{row.name}</strong> · {date(row.updatedAt)} · {t.evalRowMeta.replace("{version}", String(row.publicationVersion))}</p>
          <dl>
            {row.form.questions.map(question => {
              const answer = row.answers.find(answer => answer.questionId === question.id);
              const text = !answer ? t.evalUnanswered : typeof answer.value === "number"
                ? `${agreementLabels[answer.value - 1] ?? answer.value} (${answer.value} / 4)`
                : answer.value || t.evalUnanswered;
              return <div key={question.id}><dt>{question.label}</dt><dd>{text}</dd></div>;
            })}
          </dl>
        </article>
      ))}
    </section>
  );
}
