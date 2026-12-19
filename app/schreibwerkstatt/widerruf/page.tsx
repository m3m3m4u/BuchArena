export const dynamic = "force-dynamic";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { getRequestLocale } from "@/lib/schreibwerkstatt/i18n/server";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { legalDetails } from "@/lib/schreibwerkstatt/site-legal";
import { withdrawalMailEnabled } from "@/lib/schreibwerkstatt/withdrawal-mail";
import { WithdrawalForm } from "@/components/schreibwerkstatt/withdrawal-form";

export const metadata = { title: "Widerruf · BuchArena Schreibwerkstatt" };

async function Withdrawal(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const locale = await getRequestLocale();
  const t = getDictionary(locale).withdrawal;
  const legal = legalDetails(locale);
  const reference = (await props.searchParams).vertrag;
  const contract = typeof reference === "string" ? reference.slice(0, 400) : "";
  return <main className="container legal-page" lang={locale}>
    <h1>{t.title}</h1>
    <WithdrawalForm requestId={randomUUID()} contract={contract} locale={locale} mailEnabled={withdrawalMailEnabled()} t={t} />
    <section id="belehrung"><h2>{t.notice}</h2><p>{t.period}</p><p>{t.refund}</p>
      <address><strong>{process.env.LEGAL_OPERATOR?.trim() || "Matthias Gmeiner"}</strong><br />
        <span className="preserve-lines">{legal.address}</span><br />{legal.country}<br />
        <a className="underlined-link" href={`mailto:${legal.email}`}>{legal.email}</a>
      </address><p>{t.sample}</p>
    </section>
  </main>;
}

export default function Page(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense><Withdrawal {...props} /></Suspense>;
}
