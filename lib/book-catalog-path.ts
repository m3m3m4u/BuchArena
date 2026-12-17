export const BOOK_PAGE_SIZE = 10;

export function bookCatalogPath(page: number): string {
  return page === 1 ? "/buecher" : `/buecher?seite=${page}`;
}

export function bookGenrePath(slug: string, page = 1): string {
  return page === 1 ? `/buecher/genre/${slug}` : `/buecher/genre/${slug}?seite=${page}`;
}

export function parseCatalogPageParam(seite: string | string[] | undefined): number | null {
  if (seite === undefined) return 1;
  if (typeof seite !== "string" || !/^[1-9]\d*$/.test(seite)) return null;
  const page = Number(seite);
  if (!Number.isSafeInteger(page * BOOK_PAGE_SIZE)) return null;
  return page;
}
