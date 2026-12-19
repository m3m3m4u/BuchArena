import Link from "next/link";
import { Suspense } from "react";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { getCatalog } from "@/lib/schreibwerkstatt/catalog";
import { CatalogBrowser } from "@/components/schreibwerkstatt/catalog";
import { catalogPageFilters, catalogFilterParams } from "@/lib/schreibwerkstatt/domain/catalog-filters";
import { publicPageMetadata } from "@/lib/schreibwerkstatt/site-metadata";
import { ReloadButton } from "@/components/schreibwerkstatt/service-unavailable";
import { HomeFaq } from "@/components/schreibwerkstatt/home-faq";
import { StructuredData } from "@/components/schreibwerkstatt/structured-data";
import { homeStructuredData } from "@/lib/schreibwerkstatt/domain/structured-data";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { filterCourses } from "@/lib/schreibwerkstatt/domain/catalog";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { meta } = getDictionary();
  const params = await searchParams;
  const index = catalogFilterParams(catalogPageFilters(params)).size === 0;
  return publicPageMetadata("/schreibwerkstatt", meta.title, meta.description, undefined, "de", index);
}

export default async function SchreibwerkstattHome({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const dictionary = getDictionary();
  const { home, catalog: labels } = dictionary;
  const filters = catalogPageFilters(await searchParams);
  const catalog = await getCatalog({ ...filters, language: "de" });

  return (
    <main tabIndex={-1} lang="de" style={{ paddingBottom: "2rem" }}>
      <StructuredData
        data={homeStructuredData(
          siteOrigin(),
          "de",
          dictionary.meta.title,
          dictionary.meta.description,
          filterCourses(catalog.courses, catalog.creators, filters, "de"),
        )}
      />
      <section className="editorial-hero" aria-labelledby="hero-title">
        <div className="container hero-layout">
          <div className="hero-copy">
            <p className="eyebrow">{home.eyebrow}</p>
            <h1 id="hero-title">{home.title}</h1>
          </div>
          <div className="hero-introduction">
            <p className="hero-description">{home.description}</p>
            <a className="underlined-link" href="#kurse">
              {home.catalogLink}
            </a>
          </div>
        </div>
      </section>

      <section id="kurse" className="catalog-section" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div>
            <p className="eyebrow">{labels.intro}</p>
            <h2 id="catalog-title">{labels.title}</h2>
          </div>
        </div>
        {catalog.mode === "unavailable" ? (
          <div className="catalog-empty">
            <h3>{labels.unavailable}</h3>
            <p>{labels.unavailableDescription}</p>
            <ReloadButton />
          </div>
        ) : (
          <Suspense fallback={<p role="status">{labels.loading}</p>}>
            <CatalogBrowser
              initialFilters={filters}
              page={catalog}
              courses={catalog.courses}
              creators={catalog.creators}
              locale="de"
              labels={{ catalog: labels, artwork: dictionary.artwork }}
            />
          </Suspense>
        )}
      </section>

      <section id="creators" className="creator-invitation" aria-labelledby="creator-title">
        <div className="container invitation-layout">
          <div>
            <p className="eyebrow">{home.creatorEyebrow}</p>
            <h2 id="creator-title">
              {home.creatorTitleFirst}
              <br />
              <em>{home.creatorTitleLast}</em>
            </h2>
          </div>
          <div className="invitation-copy">
            <p>{home.creatorDescription}</p>
            <Link className="button button-primary" href="/schreibwerkstatt/werkstatt">
              {home.creatorLink}
            </Link>
            <dl>
              {home.creatorTerms.map((term) => (
                <div key={term.title}>
                  <dt>{term.title}</dt>
                  <dd>{term.description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <HomeFaq labels={home.faq} locale="de" />
    </main>
  );
}
