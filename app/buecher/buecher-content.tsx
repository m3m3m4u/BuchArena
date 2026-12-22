"use client";

import { ProgressiveImage } from "@/app/components/progressive-image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BookCard, GenreBookCount } from "@/lib/book-discovery";
import { BOOK_PAGE_SIZE, bookCatalogPath, bookGenrePath } from "@/lib/book-catalog-path";
import { normalizeGenre, getGenreSlug, GENRE_OPTIONS, type Genre } from "@/lib/genres";
import { SparklesIcon, ArrowRightIcon } from "@heroicons/react/24/outline";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedShuffleBooks(books: DiscoverBook[], seed: number): DiscoverBook[] {
  const rng = mulberry32(seed);
  const maxEmpf = Math.max(1, ...books.map((b) => b.empfehlungenCount));
  const scored = books.map((b) => ({
    book: b,
    score: 0.5 * rng() + 0.5 * b.empfehlungenCount / maxEmpf,
  }));
  scored.sort((a, b) => Number(b.book.isSelfCreated) - Number(a.book.isSelfCreated) || b.score - a.score);
  return scored.map((s) => s.book);
}


type DiscoverBook = BookCard & { empfehlungenCount: number };

type Props = {
  initialBooks: BookCard[];
  browsePage: number;
  browseTotalPages: number;
  initialQuery: string;
  initialGenre: string;
  activeGenre?: Genre;
  activeGenreSlug?: string;
  genreIntro?: string;
  totalBooksCount?: number;
  genreChips?: GenreBookCount[];
};

export default function BuecherContent({
  initialBooks,
  browsePage,
  browseTotalPages,
  initialQuery,
  initialGenre,
  activeGenre,
  activeGenreSlug,
  genreIntro,
  totalBooksCount,
  genreChips = [],
}: Props) {
  const router = useRouter();
  const [results, setResults] = useState<{ key: string; books?: DiscoverBook[] }>();
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [genreFilter, setGenreFilter] = useState(initialGenre);
  const [ageFilter, setAgeFilter] = useState("");
  const [page, setPage] = useState(1);
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 32));
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);

  const params = new URLSearchParams();
  if (debouncedQuery) params.set("q", debouncedQuery);
  if (genreFilter) params.set("genre", genreFilter);
  if (ageFilter) params.set("age", ageFilter);
  const filterKey = params.toString();
  const isBrowsing = !searchQuery.trim() && !ageFilter && genreFilter === (activeGenre ?? "");
  const isLoading = !isBrowsing && (debouncedQuery !== searchQuery.trim() || results?.key !== filterKey);
  const message = !isBrowsing && !isLoading && !results?.books
    ? "Bücher konnten nicht geladen werden."
    : "";

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (isBrowsing || !filterKey) return;

    const controller = new AbortController();
    async function loadBooks() {
      try {
        const response = await fetch("/api/books/discover?" + filterKey, { signal: controller.signal });
        if (!response.ok) throw new Error("Bücher konnten nicht geladen werden.");
        const data = (await response.json()) as { books: DiscoverBook[] };
        if (!controller.signal.aborted) setResults({ key: filterKey, books: data.books });
      } catch {
        if (!controller.signal.aborted) setResults({ key: filterKey });
      }
    }
    void loadBooks();
    return () => controller.abort();
  }, [filterKey, isBrowsing]);

  const filteredBooks = useMemo(() => {
    const filtered = (results?.books ?? []).filter((book) =>
      !genreFilter || (book.genre ?? "").split(",").some((genre) => normalizeGenre(genre.trim()) === genreFilter),
    );
    return weightedShuffleBooks(filtered, seed);
  }, [results, genreFilter, seed]);

  const totalPages = isBrowsing ? browseTotalPages : Math.max(1, Math.ceil(filteredBooks.length / BOOK_PAGE_SIZE));
  const currentPage = isBrowsing ? browsePage : page;
  const pagedBooks = isBrowsing
    ? initialBooks
    : filteredBooks.slice((page - 1) * BOOK_PAGE_SIZE, page * BOOK_PAGE_SIZE);

  const goTo = useCallback((p: number) => {
    setPage(Math.max(1, Math.min(p, totalPages)));
    document.getElementById("main-content")?.scrollTo({ top: 0, behavior: "smooth" });
  }, [totalPages]);

  function pageControl(target: number, label: string | number) {
    const isCurrent = typeof label === "number" && currentPage === target;
    const className = "btn btn-sm text-sm" + (isCurrent ? " btn-primary" : "");
    if (isBrowsing && target >= 1 && target <= totalPages) {
      const href = activeGenreSlug ? bookGenrePath(activeGenreSlug, target) : bookCatalogPath(target);
      return (
        <Link key={label} className={className} href={href} prefetch={false} aria-current={isCurrent ? "page" : undefined}>
          {label}
        </Link>
      );
    }
    return (
      <button key={label} className={className} type="button" disabled={target < 1 || target > totalPages} onClick={() => goTo(target)} aria-current={isCurrent ? "page" : undefined}>
        {label}
      </button>
    );
  }

  function handleGenreChange(nextGenre: string) {
    if (!searchQuery.trim() && !ageFilter) {
      if (!nextGenre && activeGenreSlug) {
        router.push("/buecher");
        return;
      }
      const nextSlug = nextGenre ? getGenreSlug(nextGenre) : null;
      if (nextSlug) {
        router.push(bookGenrePath(nextSlug));
        return;
      }
    }
    setGenreFilter(nextGenre);
    setPage(1);
  }

  return (
    <main className="top-centered-main">
      {/* Buchtipp-Banner */}
      <Link href="/buchempfehlung" className="w-full max-w-[1100px] rounded-2xl border border-arena-yellow/45 bg-white shadow-xs no-underline hover:border-arena-blue hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 flex gap-4 items-center text-arena-blue p-4 sm:p-5">
        <div className="p-3 bg-arena-yellow/15 rounded-xl flex-shrink-0">
          <SparklesIcon className="h-6 w-6 text-arena-blue" />
        </div>
        <div className="min-w-0 flex-1 font-sans">
          <p className="font-sans text-lg font-bold m-0">Buchtipp – intelligent nach deinen Vorlieben</p>
          <p className="font-sans text-sm opacity-90 m-0 mt-1">Beantworte ein paar kurze Fragen und erhalte eine persönliche Buchempfehlung aus unserer Bibliothek.</p>
        </div>
        <ArrowRightIcon className="h-6 w-6 ml-auto flex-shrink-0 opacity-75 hidden sm:block" />
      </Link>

      <section className="card mt-3">
        {activeGenre ? (
          <>
            <nav aria-label="Breadcrumb" className="font-sans text-xs text-arena-muted mb-2 flex items-center gap-1.5 flex-wrap">
              <Link href="/buecher" className="text-arena-link hover:underline">Bücher</Link>
              <span aria-hidden="true">/</span>
              <span className="text-arena-text font-medium">{activeGenre}</span>
            </nav>
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <h1 className="font-sans text-3xl font-extrabold text-arena-blue max-sm:text-2xl tracking-tight m-0">{activeGenre}</h1>
              {typeof totalBooksCount === "number" && (
                <span className="font-sans text-sm text-arena-muted">
                  {totalBooksCount} {totalBooksCount === 1 ? "Buch" : "Bücher"}
                </span>
              )}
            </div>
            {genreIntro && (
              <p className="font-sans text-sm text-arena-muted mt-2 mb-0 leading-relaxed">{genreIntro}</p>
            )}
          </>
        ) : (
          <h1 className="font-sans text-3xl font-extrabold text-arena-blue max-sm:text-2xl tracking-tight m-0">Bücher entdecken</h1>
        )}

        <div className="grid gap-3 w-full">
          <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue mt-4">
            Suche
            <input className="input-base font-normal" type="search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} placeholder="Titel, Untertitel, Autor, Verlag oder ISBN …" />
          </label>

          <div className="grid grid-cols-[1fr_220px] items-end gap-3 max-sm:grid-cols-1">
            <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue mt-2">
              Genre
              <select className="input-base font-normal" value={genreFilter} onChange={(e) => handleGenreChange(e.target.value)}>
                <option value="">Alle Genres</option>
                {GENRE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label className="font-sans grid gap-1 text-sm font-bold text-arena-blue mt-2">
              Alter
              <input className="input-base font-normal" type="number" min={0} value={ageFilter} onChange={(e) => { setAgeFilter(e.target.value); setPage(1); }} placeholder="z. B. 10" />
            </label>
          </div>
        </div>

        {message && <p className="font-sans text-red-700 text-sm mt-4">{message}</p>}

        {isLoading ? (
          <p className="font-sans text-arena-muted text-sm mt-4">Lade Bücher ...</p>
        ) : message ? null : pagedBooks.length === 0 ? (
          <p className="font-sans text-arena-muted text-sm mt-4">
            {isBrowsing && activeGenre ? (
              <>
                Aktuell sind in diesem Genre noch keine Bücher gelistet.{" "}
                <Link href="/buecher" className="text-arena-link hover:underline">Alle Bücher entdecken</Link>
              </>
            ) : (
              "Keine Bücher für den gewählten Filter gefunden."
            )}
          </p>
        ) : (
          <>
          <div className="grid gap-3 min-[700px]:grid-cols-2 mt-4">
            {pagedBooks.map((book) => (
              <Link
                href={`/buch/${book.id}`}
                prefetch={false}
                className="block rounded-xl no-underline text-inherit transition-shadow h-full"
                key={book.id}
              >
                <article className="card-base h-full p-4 hover:border-arena-blue hover:shadow-xs transition-all duration-200">
                  <div className="grid grid-cols-[100px_1fr] items-start gap-4 max-[400px]:grid-cols-1">
                    <div className="relative w-[100px] aspect-[2/3] overflow-hidden rounded-lg border border-arena-border-light bg-arena-bg flex items-center justify-center text-xs text-arena-muted max-[400px]:w-full max-[400px]:max-w-[120px]">
                      {book.coverImageUrl ? (
                        <ProgressiveImage src={book.coverImageUrl} alt={`Cover von ${book.title}`} fill className="object-contain rounded-lg p-1" sizes="100px" />
                      ) : (
                        <span className="font-sans px-2 text-center">Kein Cover</span>
                      )}
                    </div>
                    <div className="min-w-0 flex flex-col justify-between h-full">
                      <div>
                        <h3 className="font-sans mb-1 mt-0 [overflow-wrap:anywhere] text-base font-bold text-arena-blue">{book.title}</h3>
                        {book.subtitle && (
                          <p className="font-sans text-xs italic text-arena-muted -mt-0.5 mb-2 [overflow-wrap:anywhere]">{book.subtitle}</p>
                        )}
                      </div>
                      <div className="grid gap-0.5">
                        {(() => {
                          const lines: { label: string; value: string }[] = [];
                          lines.push({ label: "Autor", value: book.authorDisplayName });
                          if (book.genre) lines.push({ label: "Genre", value: book.genre });
                          if (book.ageFrom > 0 || book.ageTo > 0) lines.push({ label: "Alter", value: `${book.ageFrom} bis ${book.ageTo} Jahre` });
                          if (book.publicationYear) lines.push({ label: "Erscheinungsjahr", value: String(book.publicationYear) });
                          if (book.publisher) lines.push({ label: "Verlag", value: book.publisher });
                          return lines.slice(0, 4).map((l) => (
                            <p key={l.label} className="font-sans my-0.5 truncate text-xs sm:text-sm text-arena-muted">
                              <span className="font-sans font-semibold text-arena-text">{l.label}:</span> {l.value}
                            </p>
                          ));
                        })()}
                      </div>
                    </div>
                  </div>
                </article>
              </Link>
            ))}
          </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav className="flex items-center justify-center gap-2 mt-4 flex-wrap" aria-label="Katalogseiten">
                {pageControl(currentPage - 1, "← Zurück")}
                {(() => {
                  const pages: (number | "…")[] = [];
                  if (totalPages <= 7) {
                    for (let i = 1; i <= totalPages; i++) pages.push(i);
                  } else {
                    pages.push(1);
                    if (currentPage > 3) pages.push("…");
                    const start = Math.max(2, currentPage - 1);
                    const end = Math.min(totalPages - 1, currentPage + 1);
                    for (let i = start; i <= end; i++) pages.push(i);
                    if (currentPage < totalPages - 2) pages.push("…");
                    pages.push(totalPages);
                  }
                  return pages.map((p, idx) =>
                    p === "…" ? (
                      <span key={`dots-${idx}`} className="px-1 text-sm select-none">…</span>
                    ) : (
                      pageControl(p, p)
                    )
                  );
                })()}
                {pageControl(currentPage + 1, "Weiter →")}
              </nav>
            )}
          </>
        )}
      </section>

      {genreChips.length > 0 && (
        <section className="card mt-3" aria-label="Bücher nach Genre">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <h2 className="font-sans text-lg font-bold text-arena-blue m-0">
              {activeGenre ? "Weitere Genres entdecken" : "Nach Genre stöbern"}
            </h2>
            {activeGenre && (
              <Link href="/buecher" prefetch={false} className="font-sans text-sm text-arena-link hover:underline">
                Alle Bücher anzeigen →
              </Link>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {genreChips.map((item) => {
              const isCurrent = item.genre === activeGenre;
              return (
                <Link
                  key={item.slug}
                  href={bookGenrePath(item.slug)}
                  prefetch={false}
                  className={
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs sm:text-sm font-sans no-underline transition-colors " +
                    (isCurrent
                      ? "bg-arena-blue text-white border-arena-blue font-semibold"
                      : "bg-arena-bg text-arena-text border-arena-border-light hover:border-arena-blue hover:text-arena-blue")
                  }
                  aria-current={isCurrent ? "page" : undefined}
                >
                  <span>{item.genre}</span>
                  <span className={isCurrent ? "opacity-80" : "text-arena-muted"}>({item.count})</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
