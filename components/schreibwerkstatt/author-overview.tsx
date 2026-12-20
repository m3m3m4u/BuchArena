"use client";

import { useEffect, useState } from "react";
import type { AuthorReport } from "@/lib/schreibwerkstatt/db/author-report";
import type { AuthorReportQuery, SaleRow } from "@/lib/schreibwerkstatt/domain/author-report";
import { authorReportQuerySchema } from "@/lib/schreibwerkstatt/domain/author-report";
import type { AuthorFeedbackRow } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorAmount as amount } from "@/lib/schreibwerkstatt/author-display";
import { SaleDetails, FeedbackAnswer } from "./author-report-dialogs";
import { AuthorParticipants } from "./author-participants";
import { AuthorSales } from "./author-sales";
import { AuthorEvaluations } from "./author-evaluations";
import { AuthorFeedback } from "./author-feedback";
import { VoucherManager } from "./voucher-manager";

export function AuthorOverview() {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const [view, setView] = useState<AuthorReportQuery["view"] | "vouchers">("participants");
  const [courseId, setCourseId] = useState("");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [status, setStatus] = useState(""); const [page, setPage] = useState(1);
  const [data, setData] = useState<AuthorReport | null>(null);
  const [pending, setPending] = useState(true); const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(""); const [actionError, setActionError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [sale, setSale] = useState<SaleRow | null>(null);
  const [feedback, setFeedback] = useState<AuthorFeedbackRow | null>(null);
  const reportView: AuthorReportQuery["view"] = view === "vouchers" ? "participants" : view;
  const params = new URLSearchParams({ view: reportView, page: String(page), ...(courseId ? { courseId } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}), ...(reportView === "feedback" && status ? { status } : {}) });
  const query = params.toString();
  useEffect(() => {
    if (view === "vouchers") return;
    const abort = new AbortController();
    async function load() {
      setPending(true); setError("");
      try {
        if (!authorReportQuerySchema.safeParse(Object.fromEntries(new URLSearchParams(query))).success) throw new Error(t.invalidRangeError);
        const response = await fetch(`/api/schreibwerkstatt/account/author?${query}`, { cache: "no-store", signal: abort.signal });
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? t.authError : t.loadRetryError);
        const result: AuthorReport = await response.json();
        if (!abort.signal.aborted) setData(result);
      } catch (error) { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : t.loadError); }
      finally { if (!abort.signal.aborted) setPending(false); }
    }
    void load(); return () => abort.abort();
  }, [query, refresh, view, t.authError, t.invalidRangeError, t.loadError, t.loadRetryError]);
  async function exportCsv() {
    setExporting(true); setActionError("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/account/author?${query}&format=csv`, { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 413 ? t.exportLimitError : t.exportError);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a"); link.href = url; link.download = t.exportFilename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setActionError(error instanceof Error ? error.message : t.exportError); }
    finally { setExporting(false); }
  }
  const summary = data?.summary;
  const tabs = [
    ["participants", t.tabParticipants],
    ["sales", t.tabSales],
    ["vouchers", "Gutscheincodes"],
    ["feedback", t.tabFeedback],
    ["evaluations", t.tabEvaluations],
  ] as const;
  return <section className="author-overview" aria-label={t.ariaLabel}>
    <div className="author-filters">
      <label className="field-label">{t.courseLabel}<select aria-label={t.courseLabel} value={courseId} onChange={event => { setCourseId(event.target.value); setPage(1); }}><option value="">{t.allCourses}</option>{data?.courses.map(course => <option key={course.id} value={course.id}>{course.title}{course.archived ? t.archivedSuffix : ""}</option>)}</select></label>
      <label className="field-label">{t.fromLabel}<input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} /></label>
      <label className="field-label">{t.toLabel}<input type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(1); }} /></label>
      <button className="text-button" type="button" onClick={() => setRefresh(value => value + 1)} disabled={pending}>{t.refresh}</button>
    </div>
    <dl className="author-metrics">
      <div><dt>{t.metricEnrollments}</dt><dd>{pending ? "…" : summary?.enrollments ?? "–"}</dd></div>
      <div><dt>{t.metricSales}</dt><dd>{pending ? "…" : summary?.paidSales ?? "–"}</dd></div>
      <div><dt>{t.metricRevenue}</dt><dd>{pending ? "…" : summary ? amount(summary.grossCents - summary.refundedCents, ui.display.notProvided, locale) : "–"}</dd></div>
      <div><dt>{t.metricOpenShare}</dt><dd>{pending ? "…" : data ? amount(data.payoutOverview.balanceCents, ui.display.notProvided, locale) : "–"}</dd></div>
      <div><dt>{t.metricNewFeedback}</dt><dd>{pending ? "…" : summary?.newFeedback ?? "–"}</dd></div>
    </dl>
    <div className="author-tabs" role="group" aria-label={t.tabsAria}>{tabs.map(([value, label]) => <button type="button" key={value} aria-pressed={view === value} onClick={() => { setView(value); setPage(1); setActionError(""); }}>{label}</button>)}</div>
    {view === "vouchers" ? (
      <div className="author-results"><VoucherManager /></div>
    ) : error ? <p role="alert" className="form-error">{error}</p> : pending ? <p role="status">{t.loading}</p> : data && <div className="author-results">
      {data.summary.missingPaymentData > 0 && <p className="author-data-note">{t.missingPaymentNote.replace("{count}", String(data.summary.missingPaymentData))}</p>}
      {view === "participants" && <AuthorParticipants participants={data.participants} total={data.total} />}
      {view === "sales" && <AuthorSales sales={data.sales} summary={data.summary} payoutOverview={data.payoutOverview} total={data.total} exporting={exporting} onExport={exportCsv} onSelect={setSale} />}
      {view === "evaluations" && <AuthorEvaluations evaluations={data.evaluations ?? []} summary={data.evaluationSummary ?? []} total={data.total} />}
      {view === "feedback" && <AuthorFeedback feedback={data.feedback} status={status} onStatusChange={value => { setStatus(value); setPage(1); }} onSelect={setFeedback} />}
      {data.total > 0 && <nav className="author-pagination" aria-label={t.paginationAria}><button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>{t.previous}</button><span>{t.pageStatus.replace("{page}", String(page)).replace("{pages}", String(Math.max(1, Math.ceil(data.total / data.pageSize)))).replace("{total}", String(data.total))}</span><button className="button button-secondary" type="button" disabled={page * data.pageSize >= data.total} onClick={() => setPage(value => value + 1)}>{t.next}</button></nav>}
    </div>}
    {actionError && <p role="alert" className="form-error">{actionError}</p>}
    {sale && <SaleDetails sale={sale} onClose={() => setSale(null)} />}
    {feedback && <FeedbackAnswer item={feedback} onClose={() => setFeedback(null)} onSaved={() => { setFeedback(null); setRefresh(value => value + 1); }} />}
  </section>;
}
