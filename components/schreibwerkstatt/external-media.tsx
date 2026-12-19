"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useConsent } from "@/lib/schreibwerkstatt/consent";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

/** Children must not mount (including images or video metadata) before the click. */
export function ExternalMedia({ src, children }: { src: string; children: ReactNode }) {
  const locale = ("de" as const);
  const t = getDictionary(locale).platformUi.privacyAndMedia;
  const consent = useConsent();
  const [grant, setGrant] = useState<{ src: string; savedAt: number | undefined } | null>(null);
  if (grant?.src === src && grant.savedAt === consent?.savedAt) return children;
  const host = new URL(src).hostname;
  return <div className="external-media-placeholder"><p>{t.externalContentFrom} <strong>{host}</strong></p><p>{t.externalMediaNotice}</p><button className="button button-secondary" type="button" onClick={() => setGrant({ src, savedAt: consent?.savedAt })}>{t.loadOnce}</button><p><Link className="underlined-link" href="/datenschutz#externe-medien">{t.privacyLink}</Link></p></div>;
}
