import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { WorkshopOverview } from "@/components/schreibwerkstatt/workshop-overview";
import { Suspense } from "react";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.navigation.creators };
}

async function WorkshopEntry({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  if (typeof params.entwurf === "string" && /^[0-9a-f-]{36}$/i.test(params.entwurf)) redirect(`/schreibwerkstatt/werkstatt/bearbeiten?entwurf=${params.entwurf}`);
  const dictionary = await getRequestDictionary();
  return <>
    <Link className="back-link" href="/schreibwerkstatt">{dictionary.navigation.home}</Link>
    <header className="workshop-header"><h1 className="detail-title">{dictionary.navigation.creators}</h1><p className="detail-summary">{dictionary.workshop.description}</p></header>
    <WorkshopOverview labels={dictionary.account} />
  </>;
}

export default async function WorkshopPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <main tabIndex={-1} className="container workshop-overview-page"><Suspense fallback={<LocalizedLoading kind="courses" />}><WorkshopEntry {...props} /></Suspense></main>;
}
