import { publicCourseSlug } from "@/lib/schreibwerkstatt/domain/course-slug";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getRequestDictionary, getRequestLocale } from "@/lib/schreibwerkstatt/i18n/server";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import { getCourseCatalog, requireAvailableCatalog } from "@/lib/schreibwerkstatt/catalog";
import { publicPageMetadata } from "@/lib/schreibwerkstatt/site-metadata";
import { countLessons } from "@/lib/schreibwerkstatt/domain/catalog";
import { CourseCover, CreatorAvatar } from "@/components/schreibwerkstatt/course-cover";
import { Curriculum } from "@/components/schreibwerkstatt/curriculum";
import { Icon } from "@/components/schreibwerkstatt/icon";
import { CreatorSocialLinks } from "@/components/schreibwerkstatt/creator-social-links";
import { CourseBundles } from "@/components/schreibwerkstatt/offers";
import { EnrollmentControls } from "@/components/schreibwerkstatt/enrollment-controls";
import { CourseDuration } from "@/components/schreibwerkstatt/course-duration";
import type { Metadata } from "next";
import { stripePaymentsAvailable } from "@/lib/schreibwerkstatt/stripe";
import { StructuredData } from "@/components/schreibwerkstatt/structured-data";
import { courseStructuredData } from "@/lib/schreibwerkstatt/domain/structured-data";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { requireSwAdmin } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { SW_COLLECTIONS } from "@/lib/schreibwerkstatt/db/collection-names";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const { slug: segment } = await params;
  const catalog = requireAvailableCatalog(await getCourseCatalog(segment));
  const course = catalog.courses[0];
  if (!course) return { title: (await getRequestDictionary()).notFound.title, robots: { index: false } };
  const creator = catalog.creators.find((item) => item.id === course.creatorId);
  return {
    ...publicPageMetadata(`/schreibwerkstatt/kurse/${encodeURIComponent(publicCourseSlug(course))}`, course.title, course.summary, `/schreibwerkstatt/kurse/${encodeURIComponent(course.slug)}/opengraph-image`, course.language),
    ...(creator ? { authors: [{ name: creator.name, url: `${siteOrigin()}/creator/${encodeURIComponent(creator.slug)}` }] } : {}),
  };
}

export default async function CoursePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ slug: segment }, sp] = await Promise.all([params, searchParams]);
  const initialVoucherCode = typeof sp.code === "string" && sp.code.trim() ? sp.code.trim() : undefined;
  const catalog = requireAvailableCatalog(await getCourseCatalog(segment));
  const course = catalog.courses[0];
  if (!course) {
    const admin = await requireSwAdmin();
    if (admin) {
      const db = await getSwDatabase();
      const draft = await db.collection<{ _id: string }>(SW_COLLECTIONS.courseDrafts).findOne({ "publication.slug": segment }, { projection: { _id: 1 } });
      if (draft) redirect(`/admin/schreibwerkstatt/kurse/${draft._id}`);
    }
    notFound();
  }
  const canonical = publicCourseSlug(course);
  if (segment !== canonical) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === "string") qs.set(k, v);
    }
    const suffix = qs.toString();
    redirect(`/schreibwerkstatt/kurse/${canonical}${suffix ? `?${suffix}` : ""}`);
  }
  const locale = await getRequestLocale();
  const dictionary = getDictionary(locale);
  const creator = catalog.creators.find((item) => item.id === course.creatorId);
  const preview = course.lessons.find((lesson) => lesson.isPreview) ?? course.lessons.find((lesson) => lesson.hasFreeVideos);
  const t = dictionary.course;

  return <main tabIndex={-1} className="container detail-page" lang={locale}>
    <StructuredData data={courseStructuredData(siteOrigin(), course, creator, { catalog: dictionary.navigation.courses, level: dictionary.catalog.levels[course.level] }, course.priceCents !== null && course.priceCents >= 50 && stripePaymentsAvailable())} />
    <Link href="/schreibwerkstatt#kurse" className="back-link">{t.back}</Link>
    {catalog.mode === "demo" && <p className="sample-note"><strong>{t.sample}</strong><span>{t.sampleDescription}</span></p>}
    <div className="detail-layout">
      <header className="course-heading">
        <p className="eyebrow" lang={course.language}>{course.category}</p><h1 className="detail-title" lang={course.language}>{course.title}</h1><p className="detail-summary" lang={course.language}>{course.summary}</p>
        {creator && <Link className="creator-byline detail-byline" href={`/schreibwerkstatt/creator/${creator.slug}`}><CreatorAvatar creator={creator} /><span><span className="muted">{t.by}</span><strong>{creator.name}</strong></span></Link>}
        <div className="course-facts"><span>{countLessons(course)} {dictionary.catalog.lessons}</span><CourseDuration estimate={course.estimatedDuration} labels={dictionary.catalog} /><span>{dictionary.catalog.levels[course.level]}</span><span>{t.languages[course.language] ?? t.language}</span></div>
      </header>
      <div className="course-details">
        <section className="detail-section"><h2>{t.about}</h2><div className="prose" lang={course.description ? course.language : locale}>{(course.description || t.contentPending).split(/\n+/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div></section>
        {course.targetAudience && <section className="detail-section"><h2>{t.targetAudience}</h2><p className="preserve-lines" lang={course.language}>{course.targetAudience}</p></section>}
        {course.prerequisites && <section className="detail-section"><h2>{t.prerequisites}</h2><p className="preserve-lines" lang={course.language}>{course.prerequisites}</p></section>}
        {course.outcomes.length > 0 && <section className="detail-section"><h2>{t.outcomes}</h2><ul className="outcomes" lang={course.language}>{course.outcomes.map((outcome) => <li key={outcome}><Icon name="check" /><span>{outcome}</span></li>)}</ul></section>}
        <section className="detail-section"><h2>{t.curriculum}</h2><p className="section-description">{course.priceCents === 0 ? t.freeCurriculumDescription : t.curriculumDescription}</p><Curriculum course={course} labels={dictionary} /></section>
        {creator && <section className="creator-introduction detail-section"><Link href={`/schreibwerkstatt/creator/${creator.slug}`} aria-label={t.creatorProfile}><CreatorAvatar creator={creator} className="avatar-large" /></Link><div><p className="small-label">{t.by}</p><h2><Link href={`/schreibwerkstatt/creator/${creator.slug}`}>{creator.name}</Link></h2><p className="preserve-lines">{creator.bio}</p><CreatorSocialLinks links={creator.socialLinks} labels={dictionary.creator} /><Link className="underlined-link" href={`/schreibwerkstatt/creator/${creator.slug}`}>{t.creatorProfile}</Link></div></section>}
        {course.learningAvailable && <CourseBundles courseId={course.id} labels={dictionary.sales} />}
        <section className="review-note detail-section"><h2>{t.reviewTitle}</h2><p>{t.reviewNote}</p></section>
      </div>
      <aside className="course-purchase">
        <CourseCover course={course} creator={creator} labels={dictionary.artwork} />
        <div className="purchase-copy"><p className="purchase-price">{course.priceCents === null ? dictionary.catalog.pricePending : course.priceCents === 0 ? dictionary.catalog.free : formatMoney(course.priceCents, locale)}</p><p className="muted">{course.priceCents === 0 ? t.freeNote : t.priceNote}</p>
          {preview ? <Link className={`button ${course.priceCents === 0 ? "button-secondary" : "button-primary"}`} href={`/schreibwerkstatt/kurse/${course.slug}/vorschau/${preview.id}`}><Icon name="play" />{t.previewAction}</Link> : course.priceCents !== 0 && <p>{t.previewPending}</p>}
          {course.learningAvailable ? <EnrollmentControls id={course.id} slug={course.slug} labels={dictionary.learning} paid={course.priceCents !== 0} checkoutAvailable={course.priceCents !== null && course.priceCents >= 50 && stripePaymentsAvailable()} paymentNote={dictionary.sales.paymentPending} initialVoucherCode={initialVoucherCode} /> : <p className="purchase-notice">{t.purchasePending}</p>}
        </div>
      </aside>
    </div>
  </main>;
}
