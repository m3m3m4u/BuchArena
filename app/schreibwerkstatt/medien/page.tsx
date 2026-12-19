import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import { MediaLibrary } from "@/components/schreibwerkstatt/media-library";
import { AccountSections } from "@/components/schreibwerkstatt/account-sections";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.platformUi.pageTitles.media, robots: { index: false, follow: false } };
}
export default async function MediaPage() {
  const user = await currentUser(await headers());
  if (!user) redirect("/auth?redirect=/schreibwerkstatt");
  if (!user.roles.some((role) => role === "creator" || role === "admin")) redirect("/schreibwerkstatt/konto");
  const t = await getRequestDictionary();
  return <main className="container account-page" tabIndex={-1}><Link href="/schreibwerkstatt/konto" className="back-link">{t.media.back}</Link><h1>{t.media.title}</h1><AccountSections active="media" ov={t.workshop.overview} /><MediaLibrary labels={t.media} /></main>;
}
