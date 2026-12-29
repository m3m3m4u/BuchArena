import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { findAffiliate } from "@/lib/schreibwerkstatt/db/affiliates";
import { ReferralConsent } from "@/components/schreibwerkstatt/referral-consent";
import { AFFILIATE_DAYS, AFFILIATE_RATE_BPS } from "@/lib/schreibwerkstatt/domain/affiliates";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getRequestDictionary();
  return { title: t.platformUi.pageTitles.referral, robots: { index: false, follow: false } };
}

async function Recommendation({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const t = (await getRequestDictionary()).platformUi.affiliates;
  const { code } = await params;
  const { kurs } = await searchParams;
  const destination = typeof kurs === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(kurs) && kurs.length <= 200 ? `/schreibwerkstatt/kurse/${kurs}` : "/schreibwerkstatt";
  const affiliate = await findAffiliate(await getSwDatabase(), code);
  if (!affiliate) return <><h1>{t.recInactiveTitle}</h1><Link className="button button-primary" href={destination}>{t.recDiscoverCourses}</Link></>;
  const signedInUser = await currentUser(await headers());
  if (signedInUser?.managedByUserId) return <><h1>{t.recDiscoverCourses}</h1><Link className="button button-primary" href={destination}>{t.recContinueCourses}</Link></>;
  if (signedInUser && signedInUser._id === affiliate._id) return <><h1>{t.recSignedInTitle}</h1><p>{t.recSignedInBody}</p><Link className="button button-primary" href={destination}>{t.recContinueCourses}</Link></>;
  return <><p className="eyebrow">{t.recEyebrow}</p><h1>{t.recTitle}</h1><p>{t.recIntro.replace("{days}", String(AFFILIATE_DAYS)).replace("{rate}", String(AFFILIATE_RATE_BPS / 100))}</p><ReferralConsent code={code} destination={destination} /></>;
}

export default function Page(props: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <main className="container legal-page" tabIndex={-1}><Suspense fallback={<LocalizedLoading kind="referral" />}><Recommendation {...props} /></Suspense></main>;
}
