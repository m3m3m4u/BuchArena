"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/schreibwerkstatt/i18n/config";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function WithdrawalForm({ requestId, contract, locale, mailEnabled, t }: {
  requestId: string; contract: string; locale: Locale; mailEnabled: boolean; t: Dictionary["withdrawal"];
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [file, setFile] = useState("");
  const firstDownload = useRef<HTMLAnchorElement>(null);
  const busy = useRef(false);
  useEffect(() => {
    if (!file) return;
    firstDownload.current?.click();
    return () => URL.revokeObjectURL(file);
  }, [file]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const body = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) body.set(key, String(value));
    busy.current = true;
    setPending(true); setFailed(false);
    try {
      const response = await fetch("/api/schreibwerkstatt/widerruf", { method: "POST", body });
      if (!response.ok || !response.headers.get("content-disposition")?.startsWith("attachment;")) throw new Error();
      const blob = await response.blob();
      setFile(URL.createObjectURL(blob));
    } catch { setFailed(true); }
    finally { busy.current = false; setPending(false); }
  }
  if (file) return <section aria-live="polite">
    <h2>{t.receipt}</h2><p>{t.saved}</p>
    <a ref={firstDownload} className="button button-primary" href={file} download={`BuchArena Schreibwerkstatt-Widerruf-${requestId}.txt`}>{t.file}</a>
  </section>;
  return <form className="withdrawal-form" action="/api/schreibwerkstatt/widerruf" method="post" onSubmit={submit}>
    <input type="hidden" name="requestId" value={requestId} /><input type="hidden" name="locale" value={locale} />
    <p>{t.statement}</p>
    <label>{t.name}<input name="name" autoComplete="name" required maxLength={120} /></label>
    <label>{t.contract}<input name="contract" defaultValue={contract} required maxLength={400} aria-describedby="contract-hint" /></label>
    <small id="contract-hint">{t.hint}</small>
    {mailEnabled && <details><summary>{t.sendMail}</summary><label>{t.email}<input name="email" type="email" autoComplete="email" maxLength={254} /></label></details>}
    <p>{t.help}</p>
    <button className="button button-primary" type="submit" disabled={pending}>{t.confirm}</button>
    {failed && <p className="form-error" role="alert">{t.failed}</p>}
  </form>;
}
