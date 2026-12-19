import { z } from "zod";
import { coverCropSchema } from "./course-cover";
import { defaultLocale, supportedLocales } from "../i18n/config";

export const artworkSchema = z.enum(["type", "grid", "lens", "code", "notes", "speak"]);
export const publicLessonSchema = z.object({
  id: z.string(), title: z.string(), isPreview: z.boolean(), hasFreeVideos: z.boolean().optional(),
});
export const publicCreatorSchema = z.object({
  id: z.string(), slug: z.string(), name: z.string(), initials: z.string(), bio: z.string(),
  focus: z.string(), socialLinks: z.record(z.string(), z.string()),
  logoMediaId: z.uuid().optional(),
});
export const publicCourseSchema = z.object({
  id: z.string(), slug: z.string(), titleSlug: z.string().optional(), title: z.string(), summary: z.string(), description: z.string(),
  category: z.string(), language: z.enum(supportedLocales).default(defaultLocale), creatorId: z.string(), priceCents: z.number().int().nonnegative().nullable(),
  targetAudience: z.string().optional(), prerequisites: z.string().optional(),
  level: z.enum(["beginner", "intermediate", "all"]),
  learningAvailable: z.boolean().default(false),
  artwork: artworkSchema, artworkLabel: z.string(), outcomes: z.array(z.string()),
  coverMediaId: z.uuid().optional(),
  coverCrop: coverCropSchema.optional(),
  estimatedDuration: z.object({ minutes: z.number().int().nonnegative(), unknownVideos: z.number().int().nonnegative() }).optional(),
  lessons: z.array(publicLessonSchema),
});
export const previewDocumentSchema = z.object({
  type: z.literal("doc"), content: z.array(z.json()),
});
export const demoCatalogSchema = z.object({
  creators: z.array(publicCreatorSchema), courses: z.array(publicCourseSchema),
  previews: z.array(z.object({
    courseId: z.string(), lessonId: z.string(), document: previewDocumentSchema,
    glossary: z.array(z.object({ term: z.string(), definition: z.string() })),
  })),
});

export type PublicCourse = z.infer<typeof publicCourseSchema>;
export type PublicCreator = z.infer<typeof publicCreatorSchema>;
export type Artwork = z.infer<typeof artworkSchema>;
export type PreviewDocument = z.infer<typeof previewDocumentSchema>;
export type Catalog = {
  mode: "demo" | "live" | "unavailable";
  courses: PublicCourse[];
  creators: PublicCreator[];
  total?: number;
  nextOffset?: number | null;
  selectionSeed?: string;
  categories?: { name: string; count: number }[];
};

export interface CatalogFilters { query: string; category: string; price: "all" | "free" | "paid"; sort: "selection" | "price" | "title" }

export function filterCourses(courses: readonly PublicCourse[], creators: readonly PublicCreator[], filters: CatalogFilters, locale = "de"): PublicCourse[] {
  const query = filters.query.trim().toLocaleLowerCase(locale);
  const names = new Map(creators.map((creator) => [creator.id, creator.name]));
  const result = courses.filter((course) => {
    const searchable = `${course.title} ${course.summary} ${course.category} ${names.get(course.creatorId) ?? ""}`.toLocaleLowerCase(locale);
    return (course.language ?? "de") === locale
      && (!query || searchable.includes(query)) && (!filters.category || course.category === filters.category)
      && (filters.price === "all" || (filters.price === "free" ? course.priceCents === 0 : course.priceCents !== null && course.priceCents > 0));
  });
  if (filters.sort === "price") result.sort((a, b) => (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity));
  if (filters.sort === "title") result.sort((a, b) => a.title.localeCompare(b.title, locale));
  return result;
}

export function countLessons(course: PublicCourse) {
  return course.lessons.length;
}

export function getInitials(name: string, locale = "de") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toLocaleUpperCase(locale);
}
