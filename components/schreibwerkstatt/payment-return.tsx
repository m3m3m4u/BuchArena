"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PaymentOrderStatus } from "@/lib/schreibwerkstatt/domain/payments";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";


export function PaymentReturn({ id }: { id: string }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.payments;
  const [order, setOrder] = useState<PaymentOrderStatus | null>(null);
  const [error, setError] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined; let polls = 0;
    async function load() {
      try {
        const response = await fetch(`/api/schreibwerkstatt/payments/orders/${encodeURIComponent(id)}`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) { setSignIn(true); return; }
        if (!response.ok) throw new Error();
        const result: PaymentOrderStatus = await response.json();
        if (controller.signal.aborted) return;
        setOrder(result); setError(""); setSignIn(false);
        if (result.state === "pending" && ++polls < 30) timer = setTimeout(() => void load(), 2000);
      } catch { if (!controller.signal.aborted) setError(t.loadError); }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, attempt, t.loadError]);
  if (signIn) return <p><Link className="underlined-link" href={`/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/kauf/${id}`)}`}>{t.signInToView}</Link></p>;
  return <section aria-label={t.statusAria}><div role="status" aria-live="polite">{order ? <><h2>{order.title}</h2><p>{formatMoney(order.amountCents, locale)}</p>{order.state === "paid" ? <p>{t.paidNote}</p> : order.state === "refunded" ? <p>{t.refundedNote}</p> : order.state === "failed" || order.state === "expired" ? <p>{t.failedNote}</p> : <p>{t.pendingNote}</p>}{order.refundedCents > 0 && <p>{t.refundedAmount.replace("{amount}", formatMoney(order.refundedCents, locale))}</p>}</> : !error && <p>{t.loading}</p>}</div>{(order?.state === "paid" || order?.state === "refunded") && <p><Link className="underlined-link" href={`/schreibwerkstatt/konto/rechnungen/${order.id}`}>{t.viewInvoice}</Link></p>}{order && <ul>{order.courses.map(course => <li key={course.slug}><Link className="underlined-link" href={order.state === "paid" ? `/schreibwerkstatt/lernen/${course.slug}` : `/schreibwerkstatt/kurse/${course.slug}`}>{order.state === "paid" ? t.startLearningPrefix : t.toCoursePrefix}{course.title}</Link></li>)}</ul>}{error && <p className="form-error" role="alert">{error}</p>}{(!order || order.state === "pending" || error) && <button type="button" className="button button-secondary" onClick={() => setAttempt(value => value + 1)}>{t.refreshStatus}</button>}</section>;
}
