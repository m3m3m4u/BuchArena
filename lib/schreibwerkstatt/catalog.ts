import "server-only";
import { cache } from "react";
import { unstable_rethrow } from "next/navigation";
import { selectCatalog, type CatalogQuery } from "./db/catalog-selection";
import { logFailure } from "./diagnostics";
import { getInitials, type Catalog, type PublicCourse } from "./domain/catalog";
import { courseSchema, creatorSchema, productSchema, lessonSchema } from "./domain/schemas";
import { getCollections } from "./db/collections";
import { getSwDatabase } from "./db/client";
import { SW_COLLECTIONS } from "./db/collection-names";
import { publicationSchema, publishedCourse } from "./domain/publication";
import { publicLessonBlocks } from "./domain/lesson-access";
import { lessonSequence } from "./domain/lesson-sequence";
import type { DraftRecord } from "./db/drafts";
import { resolveVideoDurations } from "./video-duration";
import { activeCourseFilter, creatorIsActive } from "./db/moderation";
import { publicCatalogIndex } from "./db/catalog-index";
import { claimTitle, ensureCourseAliases, resolveTitleAlias } from "./db/course-aliases";
import { storedCourseSlug } from "./domain/course-slug";

export function requireAvailableCatalog(catalog: Catalog): Catalog {
  if (catalog.mode === "unavailable") throw new Error("CATALOG_UNAVAILABLE");
  return catalog;
}

/** Only public identifiers; sitemap generation does not load lesson snapshots or media. */
export async function getCatalogIndex() {
  if (!process.env.MONGODB_URI) throw new Error("CATALOG_UNAVAILABLE");
  return publicCatalogIndex(await getSwDatabase());
}

/** Live MongoDB public DTOs only. No demo data, email addresses, user roles, quiz solutions or locked lesson content. */
export const getCatalog = cache(async (query: CatalogQuery = {}): Promise<Catalog> => {
  if (!process.env.MONGODB_URI) return { mode: "unavailable", courses: [], creators: [] };

  try {
    const collections = await getCollections();
    const db = await getSwDatabase();
    const selection = await selectCatalog(db, { ...query, language: "de" });
    const workshopIds = selection.page.filter((row) => row.source === "workshop").map((row) => row._id);
    const normalizedIds = selection.page.filter((row) => row.source === "normalized").map((row) => row._id);

    const [snapshotDocs, courseDocs] = await Promise.all([
      workshopIds.length
        ? db.collection<DraftRecord>(SW_COLLECTIONS.courseDrafts)
            .find({ ...activeCourseFilter, "publication.status": "published", _id: { $in: workshopIds } }, { projection: { _id: 1, publication: 1 } })
            .sort({ "publication.publishedAt": -1 })
            .toArray()
        : [],
      normalizedIds.length
        ? collections.courses.find({ _id: { $in: normalizedIds } }).sort({ createdAt: -1 }).toArray()
        : [],
    ]);

    const snapshots = snapshotDocs.map((row) => ({ id: row._id, publication: publicationSchema.parse(row.publication) }));
    const courses = courseDocs.map((item) => courseSchema.parse(item));
    const ids = courses.map((course) => course._id);

    const creatorIds = Array.from(
      new Set([
        ...courses.map((course) => course.creatorId),
        ...snapshots.map((row) => row.publication.creatorId),
        ...(selection.creator ? [String(selection.creator._id)] : []),
      ]),
    );

    const [creatorDocuments, productDocuments, chapterDocuments, lessonDocuments] = await Promise.all([
      creatorIds.length ? collections.creators.find({ _id: { $in: creatorIds } }).toArray() : [],
      ids.length ? collections.products.find({ status: "published", type: "course", courseIds: { $in: ids } }).toArray() : [],
      ids.length
        ? db.collection<{ _id: string; courseId: string; order: number }>(SW_COLLECTIONS.chapters).find({ courseId: { $in: ids } }).sort({ order: 1 }).toArray()
        : [],
      ids.length
        ? db.collection<{ _id: string; courseId: string; chapterId?: string; title: string; order: number; isPreview?: boolean }>(SW_COLLECTIONS.lessons)
            .find({ courseId: { $in: ids } }, { projection: { _id: 1, courseId: 1, chapterId: 1, title: 1, order: 1, isPreview: 1 } })
            .sort({ order: 1, _id: 1 })
            .toArray()
        : [],
    ]);

    const creators = creatorDocuments.map((document) => creatorSchema.parse(document));
    const products = productDocuments.map((document) => productSchema.parse(document));
    const videoDurations = snapshots.length
      ? await resolveVideoDurations(db, snapshots.map((row) => row.publication.snapshot))
      : new Map<string, number>();

    await ensureCourseAliases(db);

    const result: Catalog = {
      mode: "live",
      total: selection.total,
      nextOffset: selection.nextOffset,
      selectionSeed: selection.selectionSeed,
      categories: selection.categories,
      creators: creators.map((creator) => ({
        id: creator._id,
        slug: creator.slug,
        name: creator.name,
        initials: getInitials(creator.name),
        bio: creator.bio,
        focus: "",
        ...(creator.logoMediaId ? { logoMediaId: creator.logoMediaId } : {}),
        socialLinks: Object.fromEntries(
          Object.entries(creator.socialLinks).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        ),
      })),
      courses: [
        ...snapshots
          .filter((row) => creators.some((creator) => creator._id === row.publication.creatorId))
          .map((row) => publishedCourse(row.id, row.publication, videoDurations)),
        ...courses
          .filter((course) => creators.some((creator) => creator._id === course.creatorId))
          .map((course): PublicCourse => ({
            id: course._id,
            slug: course.slug,
            title: course.title,
            summary: course.summary,
            description: course.description,
            category: course.category,
            language: "de",
            creatorId: course.creatorId,
            ...(course.coverMediaId ? { coverMediaId: course.coverMediaId, ...(course.coverCrop ? { coverCrop: course.coverCrop } : {}) } : {}),
            priceCents: products.find((product) => product.type === "course" && product.courseIds[0] === course._id)?.priceCents ?? null,
            level: "all",
            learningAvailable: false,
            artwork: "grid",
            artworkLabel: course.title,
            outcomes: [],
            lessons: lessonDocuments
              .filter((lesson) => lesson.courseId === course._id)
              .sort((a, b) => {
                const group = (lesson: typeof a) =>
                  lesson.chapterId ? chapterDocuments.findIndex((chapter) => chapter.courseId === course._id && chapter._id === lesson.chapterId) : -1;
                return group(a) - group(b) || a.order - b.order;
              })
              .map((lesson) => ({ id: lesson._id, title: lesson.title, isPreview: lesson.isPreview === true })),
          })),
      ].sort((a, b) => selection.page.findIndex((row) => row._id === a.id) - selection.page.findIndex((row) => row._id === b.id)),
    };

    await Promise.all(
      result.courses.map(async (course) => {
        course.titleSlug = await claimTitle(db, course.slug, course.title);
      }),
    );

    return result;
  } catch (error) {
    unstable_rethrow(error);
    logFailure("schreibwerkstatt-catalog", error);
    return { mode: "unavailable", courses: [], creators: [] };
  }
});

/** Primitive cache key shares a course read between metadata, page and preview rendering. */
export const getCourseCatalog = cache(async (segment: string) => {
  let slug = storedCourseSlug(segment);
  const code = /^(?:[a-z0-9-]+~)?~([a-zA-Z0-9-]+)$/.exec(segment)?.[1];
  if (process.env.MONGODB_URI) {
    const db = await getSwDatabase();
    await ensureCourseAliases(db);
    if (code) {
      const row = await db.collection<{ _id: string; slug: string }>(SW_COLLECTIONS.courses).findOne({ _id: code }, { projection: { slug: 1 } });
      slug = row?.slug ?? segment;
    } else {
      slug = await resolveTitleAlias(db, slug);
    }
  }
  return getCatalog({ slug });
});

/** Server-only lesson source. Project questions through previewQuizSession before rendering. */
export async function getPreviewLesson(course: PublicCourse, lessonId: string) {
  const catalog = requireAvailableCatalog(await getCourseCatalog(course.slug));
  if (!catalog.courses.some((item) => item.id === course.id)) return null;
  const metadata = course.lessons.find((lesson) => lesson.id === lessonId && (lesson.isPreview || lesson.hasFreeVideos));
  if (!metadata || catalog.mode !== "live") return null;

  const db = await getSwDatabase();
  const snapshot = await db.collection<DraftRecord>(SW_COLLECTIONS.courseDrafts).findOne(
    { _id: course.id, ...activeCourseFilter, "publication.status": "published" },
    { projection: { publication: 1 } },
  );
  if (snapshot) {
    const publication = publicationSchema.parse(snapshot.publication);
    if (!(await creatorIsActive(db, publication.creatorId))) return null;
    const lesson = publication.snapshot.lessons.find((item) => item.id === lessonId);
    if (!lesson) return null;
    const blocks = publicLessonBlocks(lesson);
    if (!lesson.isPreview && !blocks.length) return null;
    return {
      title: lesson.title,
      blocks,
      glossary: lesson.isPreview ? publication.snapshot.glossary.map(({ term, definition }) => ({ term, definition })) : [],
      questions: lesson.isPreview ? lesson.questions : [],
      sequence: lesson.isPreview ? lessonSequence(lesson) : blocks.map(({ id }) => ({ kind: "input" as const, id })),
      publicationVersion: publication.version,
    };
  }

  const collections = await getCollections();
  const document = await collections.lessons.findOne({ _id: lessonId, courseId: course.id, isPreview: true });
  if (!document) return null;
  const lesson = lessonSchema.parse(document);
  const glossary = await collections.glossaryTerms
    .find({ courseId: course.id }, { projection: { _id: 0, term: 1, definition: 1 } })
    .limit(500)
    .toArray();
  return {
    title: lesson.title,
    blocks: lesson.blocks.flatMap((block) => (block.type === "richText" ? [{ ...block, title: "" }] : [])),
    glossary: glossary.map((term) => ({ term: term.term, definition: term.definition })),
    questions: [],
    sequence: [],
    publicationVersion: 1,
  };
}
