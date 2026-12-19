import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { readLearningLesson, LearningError } from "@/lib/schreibwerkstatt/db/learning";
import { LearningPlayer } from "@/components/schreibwerkstatt/learning-player";
import { getRequestDictionary } from "@/lib/schreibwerkstatt/i18n/server";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getRequestDictionary();
  return { title: t.platformUi.pageTitles.learningArea, robots: { index: false, follow: false } };
}
export default function LearningPage(props: { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<main className="container learning-page" tabIndex={-1}><LocalizedLoading kind="lesson" /></main>}><LearningPageContent {...props} /></Suspense>;
}

async function LearningPageContent({ params }: { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug, lessonId } = await params;
  const user = await currentUser(await headers());
  if (!user) redirect(`/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/lernen/${slug}/${lessonId}`)}`);
  let data;
  try { data = await readLearningLesson(await getSwDatabase(), user._id, slug, lessonId); }
  catch (error) {
    if (error instanceof LearningError && error.status === 403) redirect(`/schreibwerkstatt/kurse/${slug}`);
    if (error instanceof LearningError && error.status === 404) notFound();
    throw error;
  }
  const dictionary = await getRequestDictionary();
  return <main className="container learning-page" tabIndex={-1}><LearningPlayer key={`${slug}-${lessonId}-${data.course.publicationVersion}`} initial={data} labels={dictionary.learning} playerLabels={dictionary.player} quizLabels={dictionary.workshop.quiz} certificateLabels={dictionary.certificates} /></main>;
}
