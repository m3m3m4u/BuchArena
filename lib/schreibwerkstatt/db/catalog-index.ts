import type { Db } from "mongodb";
import { supportedLocales } from "../i18n/config";
import { selectCatalog } from "./catalog-selection";

/** Enumerate every public page in every course language without loading lesson content. */
export async function publicCatalogIndex(db: Db) {
  const courses = new Set<string>();
  const creators = new Set<string>();
  for (const language of supportedLocales) {
    let offset: number | null = 0;
    do {
      const result = await selectCatalog(db, { offset, sort: "title", language });
      for (const row of result.page) {
        if (row.slug) courses.add(row.slug);
        if (row.creatorSlug) creators.add(row.creatorSlug);
      }
      if (result.nextOffset !== null && result.nextOffset <= offset) throw new Error("INVALID_PAGINATION");
      offset = result.nextOffset;
    } while (offset !== null);
  }
  return { courses: [...courses], creators: [...creators] };
}
