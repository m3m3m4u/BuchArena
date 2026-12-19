"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AFFILIATE_DAYS, AFFILIATE_RATE_BPS, type AffiliateReport, type AffiliateSaleRow } from "@/lib/schreibwerkstatt/domain/affiliates";
import { defaultLocale, formatLocale, formatMoney, type SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { RevenueSharing } from "./revenue-sharing";
import { Icon } from "./icon";
import { AffiliateAliasForm, AffiliateCourseSearch, type AffiliateCourseChoice } from "./affiliate-link-options";
import { PayoutHistorySection, PayoutProgressBar, PayoutStatusCell } from "./payout-schedule-panel";

export const affiliateEuro = (cents: number, locale: SupportedLocale = defaultLocale) => formatMoney(cents, locale);

export function AffiliateSales({ sales }: { sales: AffiliateSaleRow[] }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.affiliates;
  return <div className="author-table-wrap" tabIndex={0} role="region" aria-label={t.tableAria}><table className="admin-table"><caption className="sr-only">{t.tableCaption}</caption><thead><tr><th>{t.colDateCourse}</th><th>{t.colCommission}</th><th>{t.colPaidOut}</th><th>{t.colBalance}</th></tr></thead><tbody>{sales.map(sale => <tr key={sale.id}><td>{new Date(sale.purchasedAt).toLocaleDateString(formatLocale(locale))}<small>{sale.courseTitle}</small></td><td>{affiliateEuro(sale.commissionCents, locale)}<small>{t.rateAfterRefunds.replace("{rate}", String(sale.rateBps / 100))}</small></td><td>{affiliateEuro(sale.paidCents, locale)}{sale.reference && <small>{sale.reference}</small>}</td><td>{affiliateEuro(sale.balanceCents, locale)}</td></tr>)}</tbody></table></div>;
}
function AffiliateLinkField({ value }: { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    let width = 0;
    let frame = 0;
    const resize = () => {
      frame = 0;
      field.style.height = "auto";
      field.style.height = `${field.scrollHeight}px`;
      width = field.clientWidth;
    };
    resize();
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      // Resize outside the observer notification to avoid WebKit's resize loop.
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    });
    observer.observe(field);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [value]);
  return <textarea ref={ref} id="affiliate-share-link" readOnly rows={2} spellCheck={false} value={value} onFocus={event => event.target.select()} aria-describedby="affiliate-link-help" />;
}
export function AffiliateDashboard() {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const t = dict.platformUi.affiliates;
  const [report, setReport] = useState<AffiliateReport | null>(null);
  const [page, setPage] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<AffiliateCourseChoice | null>(null);
  const [origin, setOrigin] = useState("");
  const [copiedLink, setCopiedLink] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError("");
      try {
        const response = await fetch(`/api/schreibwerkstatt/account/affiliates?page=${page}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) { setOrigin(window.location.origin); setReport(data); }
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : t.loadError); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [page, epoch, t.loadError]);
  async function activate(active: boolean) {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/schreibwerkstatt/account/affiliates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setReport(data); setPage(1); setEpoch(value => value + 1);
      setMessage(active ? t.activatedNotice : t.pausedNotice);
    } catch (failure) { setError(failure instanceof Error ? failure.message : t.saveError); }
    finally { setSaving(false); }
  }
  const link = report?.affiliate && origin ? `${origin}/r/${report.affiliate.alias ?? report.affiliate.code}${selectedCourse ? `?kurs=${encodeURIComponent(selectedCourse.slug)}` : ""}` : "";
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopiedLink(link); setMessage(t.copiedNotice); }
    catch { setCopiedLink(""); setMessage(t.copyFallback); }
  }
  const thresholdLabel = report ? affiliateEuro(report.schedule.thresholdCents, locale) : "";
  return <section className="affiliate-dashboard" aria-busy={loading || saving}>
    <div className="affiliate-panel"><p className="eyebrow">{t.eyebrow}</p><h2>{t.headline.replace("{rate}", String(AFFILIATE_RATE_BPS / 100))}</h2><p>{t.intro.replace("{days}", String(AFFILIATE_DAYS)).replace("{rate}", String(AFFILIATE_RATE_BPS / 100))}</p><p className="muted">{t.rulesNote}</p><p className="muted">{t.payoutNote}</p>
      <RevenueSharing />
      {!loading && !error && <button className="button button-primary" disabled={saving} onClick={() => void activate(!report?.affiliate?.active)}>{saving ? t.saving : report?.affiliate?.active ? t.pauseLink : report?.affiliate ? t.reactivateLink : t.joinProgram}</button>}
    </div>
    {error && <div><p className="form-error" role="alert">{error}</p><button className="button button-secondary" disabled={loading} onClick={() => setEpoch(value => value + 1)}>{t.reload}</button></div>}
    {message && <p role="status">{message}</p>}
    {loading && <p role="status">{t.loading}</p>}
    {report?.affiliate && <>
      <section className="affiliate-panel affiliate-link-card" aria-labelledby="affiliate-link-heading">
        <header className="affiliate-link-header"><span className="affiliate-link-symbol"><Icon name="globe" /></span><div><p className="eyebrow">{t.linkEyebrow}</p><h2 id="affiliate-link-heading">{t.linkTitle}</h2></div><span className="affiliate-link-status">{report.affiliate.active ? <><Icon name="check" />{t.statusReady}</> : <><Icon name="clock" />{t.statusPaused}</>}</span></header>
        <p>{report.affiliate.active ? t.linkActiveDesc : t.linkPausedDesc}</p>
        <div className="affiliate-link-box"><label className="field-label" htmlFor="affiliate-share-link">{t.linkLabel}<AffiliateLinkField value={link} /></label><button type="button" className="button button-primary" disabled={loading || saving || !report.affiliate.active || !link} onClick={() => void copy()}>{copiedLink && copiedLink === link ? <><Icon name="check" />{t.linkCopied}</> : t.copyLink}</button></div>
        <div className="affiliate-link-footer"><p id="affiliate-link-help" className="muted">{t.adDisclosureHelp}</p>{link && report.affiliate.active && <Link className="underlined-link" href={link} prefetch={false}>{t.viewReferralPage} <span aria-hidden="true">↗</span></Link>}</div>
        <AffiliateAliasForm key={report.affiliate.alias ?? report.affiliate.code} alias={report.affiliate.alias} onSaved={data => { setReport(data); setCopiedLink(""); setMessage(t.aliasSavedNotice); }} />
        <details className="affiliate-course-option"><summary>{t.recommendCourseTitle}</summary><p className="muted">{t.recommendCourseNote}</p><AffiliateCourseSearch selected={selectedCourse} onSelect={course => { setSelectedCourse(course); setCopiedLink(""); }} /></details>
      </section>
      <section className="affiliate-panel" aria-labelledby="affiliate-payout-heading">
        <h2 id="affiliate-payout-heading">{t.payoutOverviewTitle}</h2>
        <p className="muted">{t.payoutScheduleRule.replace("{threshold}", thresholdLabel)}</p>
        <dl className="affiliate-stats">
          <div><dt>{t.statRegistrations}</dt><dd>{report.registrations}</dd></div>
          <div><dt>{t.statCommission}</dt><dd>{affiliateEuro(report.commissionCents, locale)}</dd></div>
          <div><dt>{t.statPaid}</dt><dd>{affiliateEuro(report.paidCents, locale)}</dd></div>
          <div><dt>{t.statBalance}</dt><dd>{affiliateEuro(report.balanceCents, locale)}</dd></div>
          <div><dt>{t.statStatus}</dt><PayoutStatusCell schedule={report.schedule} /></div>
        </dl>
        <PayoutProgressBar balanceCents={report.balanceCents} schedule={report.schedule} />
        <PayoutHistorySection payouts={report.payouts} caption={t.payoutHistoryCaption} />
      </section>
      <section><h2>{t.commissionsTitle}</h2><p className="muted">{t.commissionsNote}</p>{!report.sales.length ? <p>{t.noSalesYet}</p> : <AffiliateSales sales={report.sales} />}<div className="account-actions"><button className="button button-secondary" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>{t.previous}</button><span>{t.pageStatus.replace("{page}", String(page)).replace("{total}", String(report.total))}</span><button className="button button-secondary" disabled={loading || page * 20 >= report.total} onClick={() => setPage(page + 1)}>{t.next}</button></div></section>
    </>}
  </section>;
}
