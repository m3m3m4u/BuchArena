export const dynamic = "force-dynamic";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { ensurePaymentIndexes, type PaymentOrder } from "@/lib/schreibwerkstatt/db/payments";
import { issueInvoice } from "@/lib/schreibwerkstatt/db/invoices";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import { InvoicePrint } from "@/components/schreibwerkstatt/invoice-print";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { legalDetails } from "@/lib/schreibwerkstatt/site-legal";
import "./print.css";

const date = new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna" });

async function Invoice({ params }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const user = await currentUser(await headers());
  if (!user) redirect(`/auth?redirect=${encodeURIComponent("/schreibwerkstatt/konto/rechnungen/" + id)}`);
  const db = await getSwDatabase();
  const order = await db.collection<PaymentOrder>("sw_payment_orders").findOne({ _id: id, userId: user._id, paidAt: { $exists: true } });
  if (!order?.paidAt || !order.fulfilledAt) notFound();
  // Pre-invoice sandbox purchases have no historical billing-address snapshot.
  if (!order.invoice) await ensurePaymentIndexes(db);
  const invoice = order.invoice ?? await issueInvoice(db, order, order.paidAt);
  const sellerAddress = invoice.sellerAddress.replace(/\\n/g, "\n");
  const withdrawal = getDictionary("de").withdrawal;
  return <main lang="de" className="container legal-page customer-invoice">
    <div className="invoice-actions"><Link href="/schreibwerkstatt/konto/rechnungen">Meine Rechnungen</Link><InvoicePrint />
      <Link href={`/schreibwerkstatt/widerruf?vertrag=${encodeURIComponent(invoice.number)}`}>Vertrag widerrufen</Link></div>
    <div className="invoice-heading">
      <h1>{order.livemode ? "Rechnung" : "Testrechnung"} <span>{invoice.number}</span></h1>
      <Image unoptimized loading="eager" src="/logo.png" alt="BuchArena" width={80} height={80} />
    </div>
    {!order.livemode && <p>Sandbox – keine echte Zahlung.</p>}
    <p><strong>{invoice.seller}</strong><br/><span className="preserve-lines">{sellerAddress}</span><br/>UID: {invoice.sellerVatId}</p>
    {invoice.recipient && <p>Rechnung an: <strong>{invoice.recipient}</strong><br/><span className="preserve-lines">{invoice.address}</span>{invoice.recipientVatId && <><br/>UID: {invoice.recipientVatId}</>}</p>}
    <p>Rechnungsdatum: {date.format(invoice.issuedAt)}<br/>Leistungs- und Zahlungsdatum: {date.format(order.paidAt)}</p>
    <h2>{order.title}</h2>
    <table><thead><tr><th>Leistung</th><th>Betrag</th></tr></thead><tbody>
      {order.lines.map(line => <tr key={line.courseId}><td>{line.title}</td><td>{formatMoney(line.amountCents)}</td></tr>)}
    </tbody></table>
    {invoice.taxCents !== null && <p>Netto: {formatMoney(order.amountCents - invoice.taxCents)}<br/>
      {invoice.taxes.map((tax, i) => <span key={i}>{tax.label}{tax.percentage !== null && ` (${tax.percentage} %)`}: {formatMoney(tax.cents)}<br/></span>)}
      Umsatzsteuer gesamt: {formatMoney(invoice.taxCents)}</p>}
    {invoice.taxNote && <p>{invoice.taxNote}</p>}
    <p><strong>Gesamtbetrag: {formatMoney(order.amountCents)}</strong></p>
    {order.refundedCents > 0 && <p>Nachträglich erstattet: {formatMoney(order.refundedCents)}</p>}
    <section aria-label={withdrawal.notice}>
      <h2>{withdrawal.notice}</h2>
      <p>{withdrawal.period}</p><p>{withdrawal.refund}</p>
      <p>Widerruf an: {invoice.seller}, {sellerAddress.replace(/\n/g, ", ")}, {legalDetails().email}.</p>
      <p>{withdrawal.sample}</p>
    </section>
  </main>;
}

export default function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense><Invoice {...props} /></Suspense>;
}
