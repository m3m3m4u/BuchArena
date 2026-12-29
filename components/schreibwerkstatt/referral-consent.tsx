"use client";
import Link from "next/link";
import { useState } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function ReferralConsent({ code, destination }: { code: string; destination: string }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.affiliates;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function accept() {
    setPending(true); setError("");
    try {
      const response = await fetch("/api/schreibwerkstatt/affiliates/referral", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, consent: true }) });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error); }
      window.location.assign(destination);
    } catch (failure) { setError(failure instanceof Error ? failure.message : t.consentSaveError); setPending(false); }
  }
  return <section className="affiliate-panel"><h2>{t.consentHeading}</h2><p>{t.consentBody}</p><p>{t.consentRevokePrefix} <Link className="underlined-link" href="/impressum#affiliate">{t.consentRevokeLink}</Link>{t.consentRevokeSuffix ? ` ${t.consentRevokeSuffix}` : ""}</p><div className="account-actions"><button className="button button-primary" disabled={pending} onClick={() => void accept()}>{pending ? t.saving : t.acceptAndContinue}</button><Link className="button button-secondary" href={destination}>{t.continueWithout}</Link></div>{error && <p className="form-error" role="alert">{error}</p>}</section>;
}

export function RevokeReferral({ buttonClassName = "button button-secondary" }: { buttonClassName?: string } = {}) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.affiliates;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function revoke() {
    setPending(true); setMessage("");
    try {
      const response = await fetch("/api/schreibwerkstatt/affiliates/referral", { method: "DELETE" });
      if (!response.ok) throw new Error();
      setMessage(t.revokeSuccess);
    } catch { setMessage(t.revokeError); }
    finally { setPending(false); }
  }
  return <><button className={buttonClassName} disabled={pending} onClick={() => void revoke()}>{pending ? t.removing : t.revokeButton}</button>{message && <p role="status">{message}</p>}</>;
}
