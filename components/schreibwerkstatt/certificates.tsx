"use client";
import { useConfirm } from "./confirmation-overlay";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CertificateSummary } from "@/lib/schreibwerkstatt/domain/certificate";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
type Labels = Dictionary["certificates"];
function CertificateLinks({ value, labels }: { value: CertificateSummary; labels: Labels }) {
  return <div className="certificate-links">{value.revoked ? <p>{labels.revoked}</p> : <><a className="underlined-link" href={`/api/schreibwerkstatt/certificates/${value.id}/pdf`} download>{labels.download}</a><Link className="underlined-link" prefetch={false} href={`/schreibwerkstatt/nachweis/${value.token}`}>{labels.verify}</Link></>}</div>;
}
export function CourseCertificate({ slug, version, labels }: { slug: string; version: number; labels: Labels }) {
  const [status, setStatus] = useState<{ eligible: boolean; certificate: CertificateSummary | null } | null>(null);
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  useEffect(() => { const controller = new AbortController(); void fetch(`/api/schreibwerkstatt/learning/${slug}/certificate`, { cache: "no-store", signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error(); const value = await response.json(); if (!controller.signal.aborted) { setStatus(value); setError(""); } }).catch(() => { if (!controller.signal.aborted) setError(labels.failed); }); return () => controller.abort(); }, [slug, version, labels.failed]);
  async function issue() {
    setPending(true); setError("");
    try { const response = await fetch(`/api/schreibwerkstatt/learning/${slug}/certificate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); if (!response.ok) throw new Error(); const result = await response.json(); setStatus({ eligible: true, certificate: result.certificate }); }
    catch { setError(labels.failed); } finally { setPending(false); }
  }
  return <section className="course-certificate"><h2>{labels.title}</h2><p>{labels.requirements}</p>{status?.certificate ? <CertificateLinks value={status.certificate} labels={labels} /> : status?.eligible ? <><p>{labels.sharing}</p><button className="button button-secondary" type="button" disabled={pending} onClick={() => void issue()}>{labels.issue}</button></> : <p className="muted">{labels.notReady}</p>}{error && <p className="form-error" role="alert">{error}</p>}</section>;
}
export function CertificateLibrary({ labels }: { labels: Labels }) {
  const locale = ("de" as const);
  const [values, setValues] = useState<CertificateSummary[]>([]); const [error, setError] = useState(""); const [pending, setPending] = useState(false);
  useEffect(() => { const controller = new AbortController(); void fetch("/api/schreibwerkstatt/certificates", { cache: "no-store", signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error(); const result = await response.json(); if (!controller.signal.aborted) setValues(result.certificates); }).catch(() => { if (!controller.signal.aborted) setError(labels.failed); }); return () => controller.abort(); }, [labels.failed]);
  const confirm = useConfirm();
  async function revoke(value: CertificateSummary) { if (!await confirm(labels.confirmRevoke, { title: labels.confirmRevokeTitle, confirmLabel: labels.confirmRevokeButton })) return; setPending(true); try { const response = await fetch(`/api/schreibwerkstatt/certificates/${value.id}`, { method: "DELETE" }); if (!response.ok) throw new Error(); setValues((current) => current.map((item) => item.id === value.id ? { ...item, revoked: true } : item)); } catch { setError(labels.failed); } finally { setPending(false); } }
  if (!values.length && !error) return <section className="certificate-library"><h2>{labels.myCertificates}</h2><p className="muted">{labels.notReady}</p></section>;
  return <section className="certificate-library"><h2>{labels.myCertificates}</h2>{error && <p className="form-error" role="alert">{error}</p>}<ul className="account-draft-list">{values.map((value) => <li key={value.id}><div><h3>{value.courseTitle}</h3><p>{new Date(value.issuedAt).toLocaleDateString(formatLocale(locale))}</p><CertificateLinks value={value} labels={labels} /></div>{!value.revoked && <button className="text-button" type="button" disabled={pending} onClick={() => void revoke(value)}>{labels.revoke}</button>}</li>)}</ul></section>;
}
