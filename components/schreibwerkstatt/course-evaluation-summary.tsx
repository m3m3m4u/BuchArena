"use client";

import type { AuthorEvaluationSummary } from "@/lib/schreibwerkstatt/domain/evaluation-summary";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";

export function CourseEvaluationSummary({ groups }: { groups: AuthorEvaluationSummary[] }) {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const t = dict.feedbackUi.authorOverview;
  const agreementLabels = dict.workshop.overview.editorUi.agreementOptions;
  const decimal = (value: number, digits: number) =>
    value.toLocaleString(formatLocale(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (!groups.length) return null;
  return <section className="evaluation-summary" aria-label={t.summaryHeading}>
    <h3>{t.summaryHeading}</h3>
    <p className="muted">{t.summaryNote}</p>
    {groups.map(group => <article key={`${group.courseId}-${group.formId}`} className="evaluation-summary-course">
      <h4>{group.courseTitle}</h4>
      <p className="muted">{group.formTitle} · {group.responseCount} {group.responseCount === 1 ? t.summaryResponseOne : t.summaryResponseMany} · {t.summaryCourseVersion.replace("{versions}", group.publicationVersions.join(", "))}</p>
      {group.questions.map(question => <section className="evaluation-summary-question" key={question.id}>
        <div className="evaluation-summary-heading"><h5>{question.label}</h5>{question.type === "scale" && <strong className="evaluation-average" aria-label={question.average === null ? t.summaryNoRating : t.summaryAvgAria.replace("{average}", decimal(question.average, 2))}>{question.average === null ? "–" : decimal(question.average, 2)} <small>/ 4</small></strong>}</div>
        <p className="muted">{t.summaryCounts.replace("{answered}", String(question.answered)).replace("{unanswered}", String(question.unanswered))}</p>
        {question.type === "scale" ? <ul className="evaluation-distribution">{question.distribution.map(item => {
          const label = agreementLabels[item.value - 1] ?? String(item.value);
          const percent = question.answered ? item.count / question.answered * 100 : 0;
          return <li key={item.value}><span>{label}</span><meter min={0} max={question.answered || 1} value={item.count} aria-label={t.summaryMeterAria.replace("{label}", label).replace("{count}", String(item.count)).replace("{total}", String(question.answered))} /><span>{item.count} · {decimal(percent, 1)} %</span></li>;
        })}</ul> : <p className="evaluation-text-note">{t.summaryTextNote}</p>}
      </section>)}
    </article>)}
  </section>;
}
