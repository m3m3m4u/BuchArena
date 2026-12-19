import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { readLearningCourse, LearningError } from "@/lib/schreibwerkstatt/db/learning";

export const dynamic = "force-dynamic";

export default function LearningStart(props: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense
      fallback={
        <main className="container learning-page" tabIndex={-1}>
          <LocalizedLoading kind="lesson" />
        </main>
      }
    >
      <LearningStartContent {...props} />
    </Suspense>
  );
}

async function LearningStartContent({ params }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const user = await currentUser(await headers());
  if (!user) redirect(`/auth?redirect=${encodeURIComponent(`/schreibwerkstatt/lernen/${slug}`)}`);
  let lessonId: string | null;
  try {
    lessonId = (await readLearningCourse(await getSwDatabase(), user._id, slug)).dto.nextLessonId;
  } catch (error) {
    if (error instanceof LearningError && error.status === 403) redirect(`/schreibwerkstatt/kurse/${slug}`);
    if (error instanceof LearningError && error.status === 404) notFound();
    throw error;
  }
  if (!lessonId) notFound();
  return redirect(`/schreibwerkstatt/lernen/${slug}/${lessonId}`);
}
