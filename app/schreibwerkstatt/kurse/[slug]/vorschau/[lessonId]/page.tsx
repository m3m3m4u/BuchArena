import { publicCourseSlug } from "@/lib/schreibwerkstatt/domain/course-slug";
import { LocalizedLoading } from "@/components/schreibwerkstatt/localized-loading";
import Link from "next/link";
import { cache, Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getRequestLocale } from "@/lib/schreibwerkstatt/i18n/server";
import { getCourseCatalog, getPreviewLesson, requireAvailableCatalog } from "@/lib/schreibwerkstatt/catalog";
import { Curriculum } from "@/components/schreibwerkstatt/curriculum";
import { LessonInputs } from "@/components/schreibwerkstatt/lesson-inputs";
import { PublicLessonPreview } from "@/components/schreibwerkstatt/public-lesson-preview";
import { previewQuizSession } from "@/lib/schreibwerkstatt/domain/preview-quiz";
import { publicPageMetadata } from "@/lib/schreibwerkstatt/site-metadata";
import { StructuredData } from "@/components/schreibwerkstatt/structured-data";
import { breadcrumbData, courseUrl } from "@/lib/schreibwerkstatt/domain/structured-data";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";

export const dynamic = "force-dynamic";

const getPublicPreview = cache(async (segment: string, lessonId: string) => {
  const catalog = requireAvailableCatalog(await getCourseCatalog(segment));
  const course = catalog.courses[0];
  if (!course) notFound();
  const lesson = await getPreviewLesson(course, lessonId);
  if (!lesson) notFound();
  return { catalog, course, lesson };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug, lessonId } = await params;
  const { course, lesson } = await getPublicPreview(slug, lessonId);
  const { player } = getDictionary(course.language);
  return publicPageMetadata(`/schreibwerkstatt/kurse/${encodeURIComponent(publicCourseSlug(course))}/vorschau/${encodeURIComponent(lessonId)}`, `${lesson.title} – ${course.title}`, `${player.previewLabel}: ${lesson.title}. ${course.summary}`, `/schreibwerkstatt/kurse/${encodeURIComponent(course.slug)}/opengraph-image`, course.language);
}

async function LocalizedPreview({ params }: { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug, lessonId } = await params;
  const { catalog, course, lesson } = await getPublicPreview(slug, lessonId);
  const locale = await getRequestLocale();
  const dictionary = getDictionary(locale);
  const videosOnly = !course.lessons.find((item) => item.id === lessonId)?.isPreview;
  const t = dictionary.player;
  const ui = dictionary.platformUi.learningAndPreview;

  const origin = siteOrigin();
  const parentUrl = courseUrl(origin, publicCourseSlug(course));
  const url = `${parentUrl}/vorschau/${encodeURIComponent(lessonId)}`;
  return <main className="container preview-page" tabIndex={-1} lang={locale}>
    <StructuredData data={{
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "LearningResource", "@id": `${url}#lesson`, url, name: lesson.title, inLanguage: course.language, isAccessibleForFree: true, learningResourceType: "Lesson preview", isPartOf: { "@type": "Course", "@id": `${parentUrl}#course`, name: course.title, url: parentUrl } },
        breadcrumbData([{ name: dictionary.navigation.courses, url: `${origin}/#kurse` }, { name: course.title, url: parentUrl }, { name: lesson.title, url }]),
      ],
    }} />
    <Link href={`/schreibwerkstatt/kurse/${course.slug}`} className="back-link">{t.back}</Link>
    <div className="preview-layout">
      <aside className="preview-sidebar"><p className="small-label">{t.contents}</p><h2 lang={course.language}>{course.title}</h2><Curriculum course={course} labels={dictionary} activeLessonId={lessonId} /></aside>
      <article className="lesson-article" lang={course.language}>
        <p className="eyebrow" lang={locale}>{videosOnly ? ui.freeYoutubeEyebrow : t.previewLabel}{catalog.mode === "demo" && <span className="inline-sample">{dictionary.course.sample}</span>}</p>
        <h1 className="detail-title">{lesson.title}</h1>
        {videosOnly ? <><p lang={locale}>{ui.freeYoutubeNote}</p><LessonInputs blocks={lesson.blocks} glossary={lesson.glossary} labels={t} idPrefix={`preview-${lessonId}`} /></> :
          <PublicLessonPreview key={lessonId} slug={course.slug} lessonId={lessonId} blocks={lesson.blocks} sequence={lesson.sequence} glossary={lesson.glossary} initialQuiz={previewQuizSession(lesson.questions, lesson.publicationVersion)} labels={dictionary}>
            <footer className="lesson-end" lang={locale}><h2>{t.endTitle}</h2><p>{t.endDescription}</p><Link className="button button-primary" href={`/schreibwerkstatt/kurse/${course.slug}`}>{t.courseAction}</Link></footer>
          </PublicLessonPreview>}
      </article>
    </div>
  </main>;
}

export default function PreviewPage(props: { params: Promise<{ slug: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <Suspense fallback={<main className="container preview-page" tabIndex={-1}><LocalizedLoading kind="lesson" /></main>}><LocalizedPreview {...props} /></Suspense>;
}
