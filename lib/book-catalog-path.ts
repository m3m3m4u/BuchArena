export const BOOK_PAGE_SIZE = 10;

export function bookCatalogPath(page: number): string {
  return page === 1 ? "/buecher" : `/buecher?seite=${page}`;
}
