import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { DraftWorkshop } from "@/components/schreibwerkstatt/draft-workshop";
import { CreatorAccessNotice } from "@/components/schreibwerkstatt/creator-access-notice";

export const dynamic = "force-dynamic";

async function LocalizedDraftWorkshop() {
  const [dictionary, user] = await Promise.all([getRequestDictionary(), currentUser(await headers())]);
  const isCreator = Boolean(user?.roles.some((role) => role === "creator" || role === "admin"));
  if (!isCreator) {
    return <>
      <Link className="back-link" href="/schreibwerkstatt">{dictionary.navigation.home}</Link>
      <header className="workshop-header"><h1 className="detail-title">{dictionary.navigation.creators}</h1></header>
      <CreatorAccessNotice signedIn={Boolean(user)} redirectPath="/schreibwerkstatt/werkstatt/bearbeiten" />
    </>;
  }
  return <>
    <Link className="back-link" href="/schreibwerkstatt/werkstatt">{dictionary.course.back}</Link>
    <h1 className="sr-only">{dictionary.workshop.eyebrow}</h1>
    <DraftWorkshop labels={dictionary.workshop} playerLabels={dictionary.player} accountLabels={dictionary.account} mediaLabels={dictionary.media} />
  </>;
}

export default function WorkshopEditorPage() {
  return <main tabIndex={-1} className="container workshop-page"><Suspense fallback={<LocalizedLoading kind="editor" />}><LocalizedDraftWorkshop /></Suspense></main>;
}
