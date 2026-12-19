import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getRequestDictionary, getRequestLocale } from "@/lib/schreibwerkstatt/i18n/server";
import { getCatalog, requireAvailableCatalog } from "@/lib/schreibwerkstatt/catalog";
import { publicPageMetadata } from "@/lib/schreibwerkstatt/site-metadata";
import { catalogPageFilters, catalogFilterParams } from "@/lib/schreibwerkstatt/domain/catalog-filters";
import { Suspense } from "react";
import { CatalogBrowser } from "@/components/schreibwerkstatt/catalog";
import { CreatorSocialLinks } from "@/components/schreibwerkstatt/creator-social-links";
import { CreatorAvatar } from "@/components/schreibwerkstatt/course-cover";
import type { Metadata } from "next";
import { StructuredData } from "@/components/schreibwerkstatt/structured-data";
import { creatorStructuredData } from "@/lib/schreibwerkstatt/domain/structured-data";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const catalog = requireAvailableCatalog(await getCatalog({ creatorSlug: slug, language: locale }));
  const creator = catalog.creators.find((item) => item.slug === slug);
  const index = catalogFilterParams(catalogPageFilters(await searchParams)).size === 0;
  if (!creator) return { title: (await getRequestDictionary()).notFound.title, robots: { index: false } };
  const dictionary = getDictionary(locale);
  const title = dictionary.creator.courses.replace("{name}", creator.name);
  return publicPageMetadata(`/schreibwerkstatt/creator/${encodeURIComponent(creator.slug)}`, title, creator.bio || `${title}. ${dictionary.meta.description}`, undefined, locale, index);
}

export default async function CreatorPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const dictionary = getDictionary(locale);
  const filters = catalogPageFilters(await searchParams);
  const catalog = requireAvailableCatalog(await getCatalog({ creatorSlug: slug, language: locale, ...filters }));
  const creator = catalog.creators.find((item) => item.slug === slug);
  if (!creator) notFound();
  const courses = catalog.courses.filter((course) => course.creatorId === creator.id);
  const t = dictionary.creator;

  return <main className="container creator-page" tabIndex={-1} lang={locale}>
    <StructuredData data={creatorStructuredData(siteOrigin(), creator, locale, dictionary.navigation.courses)} />
    <Link href="/schreibwerkstatt#kurse" className="back-link">{t.back}</Link>
    <header className="creator-profile-header"><CreatorAvatar creator={creator} className="avatar-profile" /><div><p className="eyebrow">{t.label}{catalog.mode === "demo" && <span className="inline-sample">{t.sample}</span>}</p><h1 className="detail-title">{creator.name}</h1>{creator.focus && <p className="detail-summary">{creator.focus}</p>}</div></header>
    {(creator.bio || Object.values(creator.socialLinks).some(Boolean)) && <section className="creator-bio" aria-label={t.about}>{creator.bio && <p className="preserve-lines">{creator.bio}</p>}<CreatorSocialLinks links={creator.socialLinks} labels={t} /></section>}
    <section className="creator-course-section"><h2>{t.courses.replace("{name}", creator.name)}</h2><Suspense fallback={<p role="status">{dictionary.catalog.loading}</p>}><CatalogBrowser initialFilters={filters} page={catalog} creatorSlug={slug} locale={locale} courses={courses} creators={[creator]} labels={dictionary} /></Suspense></section>
  </main>;
}
