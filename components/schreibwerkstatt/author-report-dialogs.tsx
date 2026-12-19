"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { QuestionProblemReports } from "./skip-question";
import type { SaleRow } from "@/lib/schreibwerkstatt/domain/author-report";
import { feedbackStatuses, type AuthorFeedbackRow, type FeedbackReply } from "@/lib/schreibwerkstatt/domain/course-feedback";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { authorDate, authorAmount } from "@/lib/schreibwerkstatt/author-display";

export function SaleDetails({ sale, onClose }: { sale: SaleRow; onClose: () => void }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  const amount = (value: number | null) => authorAmount(value, ui.display.notProvided, locale);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className="author-detail-dialog" ref={dialog} aria-label={t.saleDetailsTitle} onClose={onClose}><header className="editor-overlay-header"><h2>{t.saleDetailsTitle}</h2><button type="button" className="text-button" onClick={() => dialog.current?.close()}>{t.close}</button></header><div className="editor-overlay-body"><p><strong>{sale.courseTitle}</strong></p><p>{sale.name} · {date(sale.purchasedAt)}</p><dl className="author-sale-details">{[
    [t.detailOrder, sale.reference],
    [t.detailAmount, amount(sale.amountCents)],
    [t.detailRefunded, amount(sale.refundedCents)],
    [t.detailTax, amount(sale.retainedTaxCents)],
    [t.detailNet, amount(sale.netCents)],
    [t.detailAuthorShare, amount(sale.authorShareCents)],
    [t.detailAffiliateShare, amount(sale.affiliateShareCents)],
    [t.detailPlatformShare, amount(sale.platformShareCents)],
    [t.detailFees, amount(sale.feeCents)],
    [t.detailPayout, amount(sale.payoutCents)],
    [t.detailPayment, ui.paymentStatuses[sale.paymentStatus]],
    [t.detailSettlementStatus, ui.payoutStatuses[sale.payoutStatus]],
    [t.detailInvoice, sale.invoiceNumber ?? ui.display.notProvided],
    [t.detailSettlementRef, sale.settlementReference ?? ui.display.notProvided],
    [t.detailPaidOutAt, sale.paidOutAt ? date(sale.paidOutAt) : t.notPaidOutYet],
  ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div></dialog>;
}
export function FeedbackAnswer({ item, onClose, onSaved }: { item: AuthorFeedbackRow; onClose: () => void; onSaved: () => void }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.authorOverview;
  const date = (value: string | null) => authorDate(value, locale, ui.display.noActivity);
  const dialog = useRef<HTMLDialogElement>(null);
  const [reply, setReply] = useState(item.reply?.message ?? "");
  const [status, setStatus] = useState<FeedbackReply["status"]>(item.status === "new" ? "read" : item.status);
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError("");
    try {
      const response = await fetch(`/api/schreibwerkstatt/account/author/feedback/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: item.version, status, reply }) });
      if (!response.ok) throw new Error(response.status === 409 ? t.feedbackConflict : t.feedbackReplyError);
      dialog.current?.close(); onSaved();
    } catch (error) { setError(error instanceof Error ? error.message : t.feedbackReplyError); }
    finally { setPending(false); }
  }
  return <dialog className="author-detail-dialog" ref={dialog} aria-label={t.feedbackModalAria} onClose={onClose}>
    <header className="editor-overlay-header"><h2>{t.feedbackModalTitle}</h2><button type="button" className="text-button" onClick={() => dialog.current?.close()}>{t.close}</button></header>
    <div className="editor-overlay-body"><p><strong>{item.name}</strong> · {date(item.createdAt)}</p><small>{item.courseTitle}{item.lessonTitle ? ` · ${item.lessonTitle}` : ""} · {ui.categories[item.category]}{item.rating ? ` · ${item.rating} / 5` : ""}</small>
      <blockquote className="feedback-original preserve-lines">{item.message}</blockquote>
      <QuestionProblemReports reports={item.questionReports} />
      <form className="feedback-form" onSubmit={save}><fieldset disabled={pending}>
        <label className="field-label">{t.yourReplyLabel}<textarea aria-label={t.yourReplyLabel} rows={5} maxLength={4000} value={reply} onChange={event => setReply(event.target.value)} /></label>
        <label className="field-label">{t.statusLabel}<select aria-label={t.statusLabel} value={status} onChange={event => setStatus(event.target.value as FeedbackReply["status"])}>{feedbackStatuses.map(value => <option key={value} value={value}>{ui.statuses[value]}</option>)}</select></label>
        <button className="button button-primary" type="submit">{pending ? t.saving : t.saveReplyAndStatus}</button>
      </fieldset></form>{error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}
