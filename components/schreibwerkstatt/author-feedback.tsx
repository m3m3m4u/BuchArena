"use client";

import { feedbackStatuses, type AuthorFeedbackRow } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorDate } from "@/lib/schreibwerkstatt/author-display";

export function AuthorFeedback({ feedback, status, onStatusChange, onSelect }: {
  feedback: AuthorFeedbackRow[]; status: string; onStatusChange: (status: string) => void; onSelect: (feedback: AuthorFeedbackRow) => void;
}) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  return (
    <>
      <div className="author-section-heading">
        <h2>{t.feedbackHeading}</h2>
        <label className="field-label">{t.feedbackStatusLabel}
          <select aria-label={t.feedbackStatusLabel} value={status} onChange={event => onStatusChange(event.target.value)}>
            <option value="">{t.feedbackAll}</option>
            {feedbackStatuses.map(value => <option key={value} value={value}>{ui.statuses[value]}</option>)}
          </select>
        </label>
      </div>
      {!feedback.length ? (
        <p className="author-empty">{t.feedbackEmpty}</p>
      ) : (
        <ul className="author-feedback-list">
          {feedback.map(row => (
            <li key={row.id}>
              <div className="author-feedback-heading">
                <strong>{row.name}</strong>
                <span className={`feedback-status feedback-status-${row.status}`}>{ui.statuses[row.status]}</span>
              </div>
              <small className="muted">{row.courseTitle}{row.lessonTitle ? ` · ${row.lessonTitle}` : t.wholeCourse} · {date(row.createdAt)}</small>
              <p className="feedback-message-preview">{row.message}</p>
              {!!Object.keys(row.questionReports ?? {}).length && <p>{t.questionReportsNote.replace("{count}", String(Object.keys(row.questionReports!).length))}</p>}
              <div className="author-feedback-heading">
                <small>{ui.categories[row.category]}{row.rating ? ` · ${row.rating} / 5` : ""}{row.reply ? t.repliedSuffix : ""}</small>
                <button type="button" className="text-button" onClick={() => onSelect(row)}>{t.readAndReply}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
