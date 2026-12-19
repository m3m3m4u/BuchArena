import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { Suspense } from "react";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { DraftWorkshop } from "@/components/schreibwerkstatt/draft-workshop";

export const dynamic = "force-dynamic";

async function LocalizedDraftWorkshop() {
  const dictionary = await getRequestDictionary();
  return <>
    <Link className="back-link" href="/schreibwerkstatt/werkstatt">{dictionary.course.back}</Link>
    <h1 className="sr-only">{dictionary.workshop.eyebrow}</h1>
    <DraftWorkshop labels={dictionary.workshop} playerLabels={dictionary.player} accountLabels={dictionary.account} mediaLabels={dictionary.media} />
  </>;
}

export default function WorkshopEditorPage() {
  return <main tabIndex={-1} className="container workshop-page"><Suspense fallback={<LocalizedLoading kind="editor" />}><LocalizedDraftWorkshop /></Suspense></main>;
}
