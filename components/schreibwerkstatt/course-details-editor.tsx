"use client";

import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import { supportedLocales, type SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import type { CoverAuthor } from "./generated-course-cover";
import { AutoTextarea } from "./auto-textarea";
import { CoverEditor } from "./cover-editor";
import { CoursePrice } from "./offers";

export function CourseDetailsEditor({ draft, onChange, labels, mediaLabels, author }: {
  draft: LocalDraft; onChange: (draft: LocalDraft) => void; labels: Dictionary["workshop"]; mediaLabels: Dictionary["media"]; author?: CoverAuthor;
}) {
  const details = labels.details;
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const salesLabels = dict.sales;
  const courseLabels = dict.course;
  return <>
          <label className="field-label course-meta-field">{labels.titleLabel}<AutoTextarea aria-label={labels.titleLabel} value={draft.title} maxLength={200} placeholder={labels.titlePlaceholder} onChange={(event) => onChange({ ...draft, title: event.target.value })} /></label>
          <label className="field-label course-meta-field">{labels.summaryLabel}<AutoTextarea aria-label={labels.summaryLabel} value={draft.summary} maxLength={500} placeholder={labels.summaryPlaceholder} onChange={(event) => onChange({ ...draft, summary: event.target.value })} /></label>
          <label className="field-label course-meta-field">{courseLabels.languageLabel}<select aria-label={courseLabels.languageLabel} value={draft.language} onChange={(event) => onChange({ ...draft, language: event.target.value as SupportedLocale })}>{supportedLocales.map((code) => <option key={code} value={code}>{courseLabels.languages[code]}</option>)}</select></label>
          <section className="course-description-fields"><h3>{details.heading}</h3>
            <div className="course-description-content">
            <label className="field-label course-meta-field">{details.description}<AutoTextarea aria-label={details.description} value={draft.description ?? ""} maxLength={20000} onChange={(event) => onChange({ ...draft, description: event.target.value })} /></label>
            <label className="field-label course-meta-field">{details.targetAudience}<AutoTextarea aria-label={details.targetAudience} value={draft.targetAudience ?? ""} maxLength={5000} onChange={(event) => onChange({ ...draft, targetAudience: event.target.value })} /></label>
            <label className="field-label course-meta-field">{details.prerequisites}<AutoTextarea aria-label={details.prerequisites} value={draft.prerequisites ?? ""} maxLength={5000} onChange={(event) => onChange({ ...draft, prerequisites: event.target.value })} /></label>
            <fieldset className="course-outcomes-editor"><legend>{details.outcomes}</legend>{(draft.outcomes ?? []).map((outcome, index) => {
              const outcomeLabel = details.outcome.replace("{number}", String(index + 1));
              return <div className="course-outcome-row" key={index}><label className="field-label course-meta-field">{outcomeLabel}<AutoTextarea aria-label={outcomeLabel} value={outcome} maxLength={500} onChange={(event) => onChange({ ...draft, outcomes: draft.outcomes!.map((value, position) => position === index ? event.target.value : value) })} /></label><button className="text-button" type="button" aria-label={details.removeOutcome.replace("{number}", String(index + 1))} onClick={() => onChange({ ...draft, outcomes: draft.outcomes!.filter((_, position) => position !== index) })}>{details.remove}</button></div>;
            })}<button className="button button-secondary" type="button" disabled={(draft.outcomes?.length ?? 0) >= 20} onClick={() => onChange({ ...draft, outcomes: [...draft.outcomes ?? [], ""] })}>{details.addOutcome}</button></fieldset>
            </div>
          </section>
          <div className="course-pricing"><CoursePrice cents={draft.priceCents ?? 0} labels={salesLabels} onChange={(priceCents) => onChange({ ...draft, priceCents })} /></div>
          <CoverEditor language={draft.language} mediaId={draft.coverMediaId} crop={draft.coverCrop} title={draft.title || labels.untitledCourse} author={author} labels={mediaLabels} onChange={(coverMediaId, coverCrop) => onChange({ ...draft, coverMediaId, coverCrop })} />
  </>;
}
