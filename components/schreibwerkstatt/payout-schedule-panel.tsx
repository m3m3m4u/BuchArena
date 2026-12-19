"use client";

import type { CreatorPayoutEntry, CreatorPayoutPeriod, CreatorPayoutSchedule } from "@/lib/schreibwerkstatt/domain/creator-payouts";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorAmount, authorDate } from "@/lib/schreibwerkstatt/author-display";

function formatIsoDay(iso: string | null, locale: "de"): string {
  if (!iso) return "–";
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(formatLocale(locale), { timeZone: "Europe/Vienna" });
}

export function PayoutStatusCell({ schedule }: { schedule: CreatorPayoutSchedule }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const amount = (value: number | null) => authorAmount(value, ui.display.notProvided, locale);
  const thresholdLabel = amount(schedule.thresholdCents);

  const statusLabels = {
    month_end_due: t.payoutStatusMonthEndDue,
    year_end_due: t.payoutStatusYearEndDue,
    below_threshold: t.payoutStatusBelowThreshold.replace("{threshold}", thresholdLabel),
    settled: t.payoutStatusSettled,
    negative_balance: t.payoutStatusNegative,
  } as const;

  const scheduleNote =
    schedule.status === "month_end_due"
      ? t.payoutNoteMonthEndDue.replace("{date}", formatIsoDay(schedule.nextPayoutDate, locale))
      : schedule.status === "year_end_due"
        ? schedule.priorYearUnpaidCents > 0
          ? t.payoutNoteYearEndOverdue
            .replace("{amount}", amount(schedule.priorYearUnpaidCents))
            .replace("{date}", formatIsoDay(schedule.nextPayoutDate, locale))
          : t.payoutNoteYearEndDue.replace("{date}", formatIsoDay(schedule.nextPayoutDate, locale))
        : schedule.status === "below_threshold"
          ? t.payoutNoteBelowThreshold
            .replace("{remaining}", amount(schedule.remainingToThresholdCents))
            .replace("{threshold}", thresholdLabel)
            .replace("{date}", formatIsoDay(schedule.nextPayoutDate, locale))
          : schedule.status === "negative_balance"
            ? t.payoutNoteNegative
            : t.payoutNoteSettled;

  return (
    <>
      <dd>
        <span
          className={`payout-badge ${
            schedule.dueNow
              ? "payout-badge-due"
              : schedule.status === "negative_balance"
                ? "payout-badge-negative"
                : ""
          }`}
        >
          {statusLabels[schedule.status]}
        </span>
      </dd>
      <small>{scheduleNote}</small>
    </>
  );
}

export function PayoutProgressBar({ balanceCents, schedule }: { balanceCents: number; schedule: CreatorPayoutSchedule }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  if (schedule.status !== "below_threshold") return null;

  const thresholdLabel = authorAmount(schedule.thresholdCents, ui.display.notProvided, locale);
  const progressPercent = schedule.thresholdCents > 0
    ? Math.max(0, Math.min(100, Math.round((Math.max(0, balanceCents) / schedule.thresholdCents) * 100)))
    : 0;

  return (
    <div
      className="payout-progress"
      role="progressbar"
      aria-label={t.payoutProgressLabel.replace("{threshold}", thresholdLabel)}
      aria-valuenow={progressPercent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="payout-progress-bar" style={{ width: `${progressPercent}%` }} />
    </div>
  );
}

export function PayoutHistorySection({ payouts, caption }: { payouts: CreatorPayoutEntry[]; caption: string }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  const amount = (value: number | null) => authorAmount(value, ui.display.notProvided, locale);

  const periodLabels: Record<CreatorPayoutPeriod, string> = {
    month_end: t.payoutPeriodMonthEnd,
    year_end: t.payoutPeriodYearEnd,
    manual: t.payoutPeriodManual,
  };

  return (
    <>
      <h3>{t.payoutHistoryTitle}</h3>
      {!payouts.length ? (
        <p className="muted">{t.payoutHistoryEmpty}</p>
      ) : (
        <div className="author-table-wrap" tabIndex={0} role="region" aria-label={t.payoutHistoryTitle}>
          <table>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                <th>{t.payoutColDate}</th>
                <th>{t.payoutColAmount}</th>
                <th>{t.payoutColPeriod}</th>
                <th>{t.payoutColReference}</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map(entry => (
                <tr key={entry.id}>
                  <td>{date(entry.createdAt)}</td>
                  <td><strong>{amount(entry.amountCents)}</strong></td>
                  <td>{periodLabels[entry.periodKind]}</td>
                  <td>{entry.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
