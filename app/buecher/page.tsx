import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import {
  BOOK_PAGE_SIZE,
  bookCatalogPath,
  bookGenrePath,
  parseCatalogPageParam,
} from "@/lib/book-catalog-path";
import { discoverBooks, getCatalogGenreCounts } from "@/lib/book-discovery";
import { getGenreSlug, isGenreSeoEligible, normalizeGenre } from "@/lib/genres";
import BuecherContent from "./buecher-content";

type Props = {
  searchParams: Promise<{ seite?: string | string[]; q?: string | string[]; genre?: string | string[] }>;
};

async function readCatalogParams(searchParams: Props["searchParams"]) {
  const { seite, q, genre } = await searchParams;
  const page = parseCatalogPageParam(seite);
  if (page === null) {
    notFound();
  }

  return {
    page,
    query: typeof q === "string" ? q.trim() : "",
    genre: typeof genre === "string" ? normalizeGenre(genre) : "",
  };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page, query, genre } = await readCatalogParams(searchParams);
  if (query || genre) {
    return { robots: { index: false, follow: true }, alternates: { canonical: null } };
  }

  const canonical = bookCatalogPath(page);
  return {
    ...(page > 1 ? { title: `Bücher entdecken – Seite ${page}` } : {}),
    alternates: { canonical },
  };
}

export default async function BuecherPage({ searchParams }: Props) {
  const { page, query, genre } = await readCatalogParams(searchParams);
  if (!query && genre) {
    const canonicalSlug = getGenreSlug(genre);
    if (canonicalSlug) {
      permanentRedirect(bookGenrePath(canonicalSlug, page));
    }
  }

  const [{ books, total }, genreCounts] = await Promise.all([
    discoverBooks({ page }),
    getCatalogGenreCounts(),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / BOOK_PAGE_SIZE));
  if (page > totalPages) notFound();

  const seoGenreChips = genreCounts.filter((item) =>
    isGenreSeoEligible(item.genre, item.count),
  );

  return (
    <BuecherContent
      key={JSON.stringify([page, query, genre])}
      initialBooks={books}
      browsePage={page}
      browseTotalPages={totalPages}
      initialQuery={query}
      initialGenre={genre}
      genreChips={seoGenreChips}
    />
  );
}
