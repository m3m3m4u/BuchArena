"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { euroCents, offerInputSchema, type OfferSummary, type OfferCourse, type PublicOffer } from "@/lib/schreibwerkstatt/domain/offers";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import { CheckoutButton } from "./checkout-button";
import { EditorHelp } from "./editor-help";
type Labels = Dictionary["sales"];
export function CoursePrice({ cents, onChange, labels }: { cents: number; onChange: (value: number) => void; labels: Labels }) {
  const [state, setState] = useState({ cents, text: (cents / 100).toFixed(2).replace(".", ",") });
  if (state.cents !== cents) setState({ cents, text: (cents / 100).toFixed(2).replace(".", ",") });
  const value = state.text;
  const parsed = euroCents(value);
  return <div className="editor-field-with-help"><label className="field-label"><span>{labels.price}</span><input inputMode="decimal" value={value} aria-invalid={parsed === null} onChange={(event) => { const next = euroCents(event.target.value); setState({ cents: next ?? cents, text: event.target.value }); if (next !== null) onChange(next); }} onBlur={() => { if (parsed === null) setState({ cents, text: (cents / 100).toFixed(2).replace(".", ",") }); }} /></label><EditorHelp title={labels.price}><p>{labels.priceHint}</p></EditorHelp>{parsed === null && <p className="form-error" role="alert">{labels.invalidPrice}</p>}</div>;
}
function OfferEditor({ saved, courses, labels, onSaved }: { saved?: OfferSummary; courses: OfferCourse[]; labels: Labels; onSaved: (value: OfferSummary) => void }) {
  const [title, setTitle] = useState(saved?.title ?? ""); const [price, setPrice] = useState(saved ? (saved.priceCents / 100).toFixed(2) : "");
  const [courseIds, setCourseIds] = useState<string[]>(saved?.courseIds ?? []); const [status, setStatus] = useState(saved?.status ?? "draft");
  const [pending, setPending] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  const input = offerInputSchema.safeParse({ title, priceCents: euroCents(price), courseIds, status });
  async function save() {
    if (!input.success || pending) return; setPending(true); setError(""); setMessage("");
    try { const response = await fetch(saved ? `/api/schreibwerkstatt/account/offers/${saved.id}` : "/api/schreibwerkstatt/account/offers", { method: saved ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(saved ? { offer: input.data, version: saved.version } : input.data) }); if (!response.ok) throw new Error(); const result = await response.json(); onSaved(result.offer); setMessage(labels.saved); }
    catch { setError(labels.failed); } finally { setPending(false); }
  }
  const choices = [...courses, ...courseIds.filter((id) => !courses.some((course) => course.id === id)).map((id) => ({ id, title: labels.missingCourse, slug: "" }))];
  return <details className="offer-editor"><summary>{saved?.title ?? labels.create}</summary><label className="field-label">{labels.name}<input value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></label><label className="field-label">{labels.bundlePrice}<input inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} /></label><fieldset><legend>{labels.courses}</legend>{choices.map((course) => <label className="offer-choice" key={course.id}><input type="checkbox" checked={courseIds.includes(course.id)} onChange={(event) => setCourseIds((ids) => event.target.checked ? [...ids, course.id] : ids.filter((id) => id !== course.id))} />{course.title}</label>)}</fieldset><label className="field-label">{labels.status}<select aria-label={labels.status} value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>{Object.entries(labels.statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label><button className="button button-secondary" type="button" disabled={pending || !input.success} onClick={() => void save()}>{labels.save}</button>{message && <p role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}</details>;
}
export function OfferManager({ labels }: { labels: Labels }) {
  const [data, setData] = useState<{ offers: OfferSummary[]; courses: OfferCourse[] } | null>(null); const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback((signal?: AbortSignal) => fetch("/api/schreibwerkstatt/account/offers", { cache: "no-store", signal }).then(async (response) => { if (!response.ok) throw new Error(); const value = await response.json(); if (!signal?.aborted) { setData(value); setError(""); } }).catch(() => { if (!signal?.aborted) setError(labels.failed); }), [labels.failed]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);
  const updated = (value: OfferSummary) => { setData((current) => current ? { ...current, offers: [value, ...current.offers.filter((item) => item.id !== value.id)] } : current); setMessage(labels.saved); };
  return <section className="offer-manager"><h2>{labels.title}</h2><p>{labels.bundleNote}</p>{message && <p role="status">{message}</p>}{error && <><p role="alert" className="form-error">{error}</p><button type="button" className="text-button" onClick={() => void load()}>{labels.reload}</button></>}{data && <>{data.courses.length < 2 ? <p className="muted">{labels.noCourses}</p> : <OfferEditor key={data.offers.length} courses={data.courses} labels={labels} onSaved={updated} />}{data.offers.map((offer) => <OfferEditor key={`${offer.id}-${offer.version}`} saved={offer} courses={data.courses} labels={labels} onSaved={updated} />)}</>}</section>;
}
export function CourseBundles({ courseId, labels }: { courseId: string; labels: Labels }) {
  const locale = ("de" as const);
  const [offers, setOffers] = useState<PublicOffer[]>([]);
  useEffect(() => { const controller = new AbortController(); void fetch(`/api/schreibwerkstatt/offers?courseId=${courseId}`, { cache: "no-store", signal: controller.signal }).then(async (response) => { if (response.ok) { const result = await response.json(); if (!controller.signal.aborted) setOffers(result.offers); } }).catch(() => {}); return () => controller.abort(); }, [courseId]);
  if (!offers.length) return null;
  return <section className="detail-section"><h2>{labels.inBundle}</h2>{offers.map((offer) => <article className="public-offer" key={offer.id}><h3>{offer.title}</h3><p>{formatMoney(offer.priceCents, locale)}</p><ul>{offer.courses.map((course) => <li key={course.id}><Link href={`/schreibwerkstatt/kurse/${course.slug}`}>{course.title}</Link></li>)}</ul>{offer.checkoutAvailable ? <CheckoutButton kind="offer" productId={offer.id} returnPath={`/schreibwerkstatt/kurse/${offer.courses[0].slug}`} /> : <p className="muted">{labels.paymentPending}</p>}</article>)}</section>;
}
