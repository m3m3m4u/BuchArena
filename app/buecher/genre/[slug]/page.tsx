import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BOOK_PAGE_SIZE,
  bookGenrePath,
  parseCatalogPageParam,
} from "@/lib/book-catalog-path";
import { discoverBooks, getCatalogGenreCounts } from "@/lib/book-discovery";
import { getGenreIntro, getGenreMetaDescription } from "@/lib/genre-seo";
import {
  genreFromSlug,
  genreToSlug,
  isGenreSeoEligible,
  type Genre,
} from "@/lib/genres";
import BuecherContent from "../../buecher-content";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ seite?: string | string[] }>;
};

const BASE_URL = "https://bucharena.org";

const getGenrePageData = cache(async (genre: Genre, page: number) => {
  const [catalog, genreCounts] = await Promise.all([
    discoverBooks({ genre, page }),
    getCatalogGenreCounts(),
  ]);
  return { ...catalog, genreCounts };
});

async function resolveGenreRequest(
  params: Props["params"],
  searchParams: Props["searchParams"],
) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const genre = genreFromSlug(slug);
  if (!genre) notFound();

  const page = parseCatalogPageParam(query.seite);
  if (page === null) notFound();

  return { genre, slug: genreToSlug(genre), page };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { genre, slug, page } = await resolveGenreRequest(params, searchParams);
  const { total } = await getGenrePageData(genre, page);
  const totalPages = Math.max(1, Math.ceil(total / BOOK_PAGE_SIZE));
  if (page > totalPages) notFound();

  const indexable = isGenreSeoEligible(genre, total);
  const path = bookGenrePath(slug, page);
  const fullUrl = BASE_URL + path;
  const title =
    page > 1
      ? `${genre} – Bücher entdecken (Seite ${page})`
      : `${genre} – Bücher entdecken`;
  const description = getGenreMetaDescription(genre, total);

  return {
    title,
    description,
    openGraph: {
      title: `${genre} – Bücher entdecken | BuchArena`,
      description,
      url: fullUrl,
      images: [{ url: "/logo.png", width: 512, height: 512, alt: "BuchArena Logo" }],
    },
    ...(indexable
      ? { alternates: { canonical: fullUrl } }
      : { robots: { index: false, follow: true }, alternates: { canonical: null } }),
  };
}

export default async function BuecherGenrePage({ params, searchParams }: Props) {
  const { genre, slug, page } = await resolveGenreRequest(params, searchParams);
  const { books, total, genreCounts } = await getGenrePageData(genre, page);
  const totalPages = Math.max(1, Math.ceil(total / BOOK_PAGE_SIZE));
  if (page > totalPages) notFound();

  const seoGenreChips = genreCounts.filter((item) =>
    isGenreSeoEligible(item.genre, item.count),
  );
  const pageUrl = BASE_URL + bookGenrePath(slug, page);
  const firstPageUrl = BASE_URL + bookGenrePath(slug, 1);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Startseite", item: BASE_URL },
          { "@type": "ListItem", position: 2, name: "Bücher", item: `${BASE_URL}/buecher` },
          { "@type": "ListItem", position: 3, name: genre, item: firstPageUrl },
        ],
      },
      {
        "@type": "CollectionPage",
        name: `${genre} – Bücher entdecken`,
        description: getGenreMetaDescription(genre, total),
        url: pageUrl,
        inLanguage: "de-DE",
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: total,
          itemListElement: books.map((book, index) => ({
            "@type": "ListItem",
            position: (page - 1) * BOOK_PAGE_SIZE + index + 1,
            url: `${BASE_URL}/buch/${book.id}`,
            name: book.title,
          })),
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c").replace(/>/g, "\\u003e"),
        }}
      />
      <BuecherContent
        key={JSON.stringify(["genre", slug, page])}
        initialBooks={books}
        browsePage={page}
        browseTotalPages={totalPages}
        initialQuery=""
        initialGenre={genre}
        activeGenre={genre}
        activeGenreSlug={slug}
        genreIntro={getGenreIntro(genre)}
        totalBooksCount={total}
        genreChips={seoGenreChips}
      />
    </>
  );
}
