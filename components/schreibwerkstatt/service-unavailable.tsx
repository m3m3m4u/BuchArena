"use client";

import { useTransition } from "react";
import Link from "next/link";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function ReloadButton() {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.serviceUnavailable;
  return (
    <button className="button button-secondary" type="button" onClick={() => window.location.reload()}>
      {t.reload}
    </button>
  );
}

export function ServiceUnavailable({ retry }: { retry: () => void }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.serviceUnavailable;
  const [pending, startTransition] = useTransition();
  return (
    <main id="main-content" tabIndex={-1} className="container not-found">
      <p className="eyebrow">BuchArena Schreibwerkstatt</p>
      <h1>{t.title}</h1>
      <p>{t.description}</p>
      <div className="account-actions">
        <button className="button button-primary" type="button" disabled={pending} onClick={() => startTransition(retry)}>
          {pending ? t.retrying : t.retry}
        </button>
        <Link className="underlined-link" href="/schreibwerkstatt">
          {t.home}
        </Link>
      </div>
    </main>
  );
}
