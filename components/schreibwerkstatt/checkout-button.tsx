"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";


export function CheckoutButton({ kind, productId, returnPath }: { kind: "course" | "offer"; productId: string; returnPath: string }) {
  const locale = ("de" as const);
  const dictionary = getDictionary(locale);
  const t = dictionary.platformUi.payments;
  const requestId = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  async function checkout() {
    if (pending) return;
    setPending(true); setError(""); setSignIn(false);
    requestId.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/schreibwerkstatt/payments/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, productId, requestId: requestId.current }) });
      if (response.status === 401) { setSignIn(true); return; }
      if (response.status === 409) { requestId.current = null; setError(t.conflictError); return; }
      if (response.status === 429) { setError(t.rateLimitError); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      const url = new URL(result.url);
      if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com" || url.username || url.password || url.port) throw new Error();
      window.location.assign(url.href);
    } catch { setError(t.startError); }
    finally { setPending(false); }
  }
  return <div><p><Link className="underlined-link" href="/schreibwerkstatt/widerruf#belehrung">{dictionary.withdrawal.notice}</Link></p>
    <button className="button button-primary" type="button" disabled={pending} onClick={() => void checkout()}>{pending ? t.preparing : t.buyNow}</button>{signIn && <p><Link className="underlined-link" href={`/auth?redirect=${encodeURIComponent(returnPath)}`}>{t.signInToBuy}</Link></p>}{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
