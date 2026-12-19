import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { headers } from "next/headers";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { WorkshopOverview } from "@/components/schreibwerkstatt/workshop-overview";
import { CreatorAccessNotice } from "@/components/schreibwerkstatt/creator-access-notice";
import { Suspense } from "react";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.navigation.creators };
}

async function WorkshopEntry({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const user = await currentUser(await headers());
  const isCreator = Boolean(user?.roles.some((role) => role === "creator" || role === "admin"));
  if (isCreator && typeof params.entwurf === "string" && /^[0-9a-f-]{36}$/i.test(params.entwurf)) {
    redirect(`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${params.entwurf}`);
  }
  const dictionary = await getRequestDictionary();
  return <>
    <Link className="back-link" href="/schreibwerkstatt">{dictionary.navigation.home}</Link>
    <header className="workshop-header"><h1 className="detail-title">{dictionary.navigation.creators}</h1><p className="detail-summary">{dictionary.workshop.description}</p></header>
    {isCreator ? (
      <WorkshopOverview labels={dictionary.account} />
    ) : (
      <CreatorAccessNotice signedIn={Boolean(user)} redirectPath="/schreibwerkstatt/werkstatt" />
    )}
  </>;
}

export default async function WorkshopPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <main tabIndex={-1} className="container workshop-overview-page"><Suspense fallback={<LocalizedLoading kind="courses" />}><WorkshopEntry {...props} /></Suspense></main>;
}
