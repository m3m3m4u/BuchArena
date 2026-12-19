import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { certificateSchema, type Certificate } from "@/lib/schreibwerkstatt/domain/certificate";
import { formatLocale } from "@/lib/schreibwerkstatt/i18n/config";
import { getRequestDictionary, getRequestLocale } from "@/lib/schreibwerkstatt/i18n/server";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getRequestDictionary();
  return { title: t.certificates.verifyPageTitle, robots: { index: false, follow: false } };
}

async function LocalizedVerifyPage({ params }: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await params;
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) notFound();
  const row = await (await getSwDatabase()).collection<Certificate>("sw_certificates").findOne({ token, revokedAt: { $exists: false }, active: true });
  if (!row) notFound();
  const value = certificateSchema.parse(row);
  const locale = await getRequestLocale();
  const labels = (await getRequestDictionary()).certificates;
  return <main className="container account-page" tabIndex={-1}><p className="eyebrow">BuchArena Schreibwerkstatt</p><h1>{labels.title}</h1><p>{labels.valid}</p><dl className="certificate-facts"><dt>{labels.participant}</dt><dd>{value.participantName}</dd><dt>{labels.course}</dt><dd>{value.courseTitle}</dd><dt>{labels.by}</dt><dd>{value.creatorName}</dd><dt>{labels.date}</dt><dd>{value.issuedAt.toLocaleDateString(formatLocale(locale), { timeZone: "Europe/Vienna" })}</dd><dt>{labels.version}</dt><dd>{value.publicationVersion}</dd></dl><p>{labels.pdfCompleted.replace("{lessons}", String(value.lessonCount)).replace("{questions}", String(value.questionCount))}</p></main>;
}

export default function VerifyPage(props: { params: Promise<{ token: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<main className="container account-page" tabIndex={-1}><LocalizedLoading kind="account" /></main>}><LocalizedVerifyPage {...props} /></Suspense>;
}
