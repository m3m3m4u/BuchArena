"use client";

import type { AuthorSummary, SaleRow } from "@/lib/schreibwerkstatt/domain/author-report";
import { AFFILIATE_AUTHOR_RATE_BPS, STANDARD_AUTHOR_RATE_BPS } from "@/lib/schreibwerkstatt/domain/affiliates";
import type { CreatorPayoutOverview } from "@/lib/schreibwerkstatt/domain/creator-payouts";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorDate, authorAmount } from "@/lib/schreibwerkstatt/author-display";
import { RevenueSharing } from "./revenue-sharing";
import { PayoutHistorySection, PayoutProgressBar, PayoutStatusCell } from "./payout-schedule-panel";

export function AuthorSales({ sales, summary, payoutOverview, total, exporting, onExport, onSelect }: {
  sales: SaleRow[];
  summary: AuthorSummary;
  payoutOverview: CreatorPayoutOverview;
  total: number;
  exporting: boolean;
  onExport: () => Promise<void>;
  onSelect: (sale: SaleRow) => void;
}) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  const amount = (value: number | null) => authorAmount(value, ui.display.notProvided, locale);

  const { schedule } = payoutOverview;
  const thresholdLabel = amount(schedule.thresholdCents);

  return (
    <>
      <RevenueSharing />

      <section className="affiliate-panel" aria-labelledby="creator-payout-heading">
        <h2 id="creator-payout-heading">{t.payoutOverviewTitle}</h2>
        <p className="muted">{t.payoutScheduleRule.replace("{threshold}", thresholdLabel)}</p>
        <dl className="affiliate-stats">
          <div><dt>{t.payoutStatEarned}</dt><dd>{amount(payoutOverview.earnedCents)}</dd></div>
          <div><dt>{t.payoutStatPaid}</dt><dd>{amount(payoutOverview.paidOutCents)}</dd></div>
          <div><dt>{t.payoutStatBalance}</dt><dd>{amount(payoutOverview.balanceCents)}</dd></div>
          <div>
            <dt>{t.payoutStatStatus}</dt>
            <PayoutStatusCell schedule={schedule} />
          </div>
        </dl>
        <PayoutProgressBar balanceCents={payoutOverview.balanceCents} schedule={schedule} />
        <PayoutHistorySection payouts={payoutOverview.payouts} caption={t.payoutHistoryCaption} />
      </section>

      <div className="author-section-heading">
        <h2>{t.salesTitle}</h2>
        <button type="button" className="button button-secondary" disabled={exporting || !total} onClick={() => void onExport()}>
          {exporting ? t.exporting : t.exportCsv}
        </button>
      </div>
      <dl className="author-settlement">
        <div><dt>{t.metricGross}</dt><dd>{amount(summary.grossCents)}</dd></div>
        <div><dt>{t.metricRefunded}</dt><dd>{amount(summary.refundedCents)}</dd></div>
        <div><dt>{t.metricAuthorShare}</dt><dd>{amount(summary.authorShareCents)}</dd></div>
        <div><dt>{t.metricFees}</dt><dd>{amount(summary.feeCents)}</dd></div>
        <div><dt>{t.metricPendingPayout}</dt><dd>{amount(summary.pendingPayoutCents)}</dd></div>
        <div><dt>{t.metricPaidOut}</dt><dd>{amount(summary.paidOutCents)}</dd></div>
      </dl>
      {!sales.length ? (
        <p className="author-empty">{t.salesEmpty}</p>
      ) : (
        <div className="author-table-wrap" tabIndex={0} role="region" aria-label={t.salesAria}>
          <table>
            <caption className="sr-only">{t.salesTableCaption}</caption>
            <thead>
              <tr>
                <th>{t.colPurchasedAt}</th>
                <th>{t.colBuyer}</th>
                <th>{t.colCourseOrder}</th>
                <th>{t.colAmount}</th>
                <th>{t.colAuthorShare}</th>
                <th>{t.colPayment}</th>
                <th>{t.colSettlement}</th>
              </tr>
            </thead>
            <tbody>
              {sales.map(row => (
                <tr key={row.id}>
                  <td>{date(row.purchasedAt)}</td>
                  <td><strong>{row.name}</strong>{row.email && <small>{row.email}</small>}</td>
                  <td>{row.courseTitle}<small>{row.reference}</small></td>
                  <td>{amount(row.amountCents)}{row.refundedCents > 0 && <small>{t.refundedInline.replace("{amount}", amount(row.refundedCents))}</small>}</td>
                  <td>
                    <strong>{amount(row.authorShareCents)}</strong>
                    <small>
                      {row.hasAffiliate
                        ? t.shareWithAffiliate.replace("{rate}", String(AFFILIATE_AUTHOR_RATE_BPS / 100))
                        : t.shareWithoutAffiliate.replace("{rate}", String(STANDARD_AUTHOR_RATE_BPS / 100))}
                    </small>
                  </td>
                  <td>{ui.paymentStatuses[row.paymentStatus]}</td>
                  <td>
                    <button className="text-button" type="button" onClick={() => onSelect(row)}>{t.viewDetails}</button>
                    <small>{ui.payoutStatuses[row.payoutStatus]}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
