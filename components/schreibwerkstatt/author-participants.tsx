"use client";

import type { ParticipantRow } from "@/lib/schreibwerkstatt/domain/author-report";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorDate } from "@/lib/schreibwerkstatt/author-display";

export function AuthorParticipants({ participants, total }: { participants: ParticipantRow[]; total: number }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  return (
    <>
      <p className="muted author-caption">{t.participantsCaption.replace("{total}", String(total))}</p>
      {!participants.length ? (
        <p className="author-empty">{t.participantsEmpty}</p>
      ) : (
        <div className="author-table-wrap" tabIndex={0} role="region" aria-label={t.participantsAria}>
          <table>
            <caption className="sr-only">{t.participantsTableCaption}</caption>
            <thead>
              <tr>
                <th>{t.colEnrolledAt}</th><th>{t.colParticipant}</th><th>{t.colCourse}</th>
                <th>{t.colProgress}</th><th>{t.colLastActive}</th><th>{t.colAccess}</th>
              </tr>
            </thead>
            <tbody>
              {participants.map(row => (
                <tr key={row.id}>
                  <td>{date(row.enrolledAt)}</td>
                  <td><strong>{row.name}</strong>{row.email && <small>{row.email}</small>}</td>
                  <td>{row.courseTitle}</td>
                  <td>
                    <progress value={row.percent} max={100} aria-label={t.progressAria.replace("{name}", row.name).replace("{course}", row.courseTitle)} />
                    <small>{t.progressDetail.replace("{completed}", String(row.completed)).replace("{total}", String(row.totalLessons)).replace("{percent}", String(row.percent))}</small>
                  </td>
                  <td>{date(row.lastActiveAt)}</td>
                  <td>{row.source === "assignment" ? t.accessAssigned : row.source === "free" ? t.accessFree : row.source === "voucher" ? t.accessVoucher : t.accessPurchased}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
