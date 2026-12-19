import "server-only";

import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { getCatalog } from "@/lib/schreibwerkstatt/catalog";
import type { DraftRecord } from "@/lib/schreibwerkstatt/db/drafts";
import { publicationSchema } from "@/lib/schreibwerkstatt/domain/publication";
import { videoSource } from "@/lib/schreibwerkstatt/domain/video-source";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { courseLinkSlugs, publicCourseSlug } from "@/lib/schreibwerkstatt/domain/course-slug";
import { courseUrl } from "@/lib/schreibwerkstatt/domain/structured-data";
import type { SupportedLocale } from "@/lib/schreibwerkstatt/i18n/config";
import type { PublicCourse } from "@/lib/schreibwerkstatt/domain/catalog";

export type PublicCourseSearch = {
  title?: string;
  hasYoutube?: boolean;
  language?: SupportedLocale;
  offset: number;
  limit: number;
};

export type PublicCourseVideo = {
  id: string;
  title: string;
  lessonId: string;
  lessonTitle: string;
  url: string;
  videoId: string;
  embedUrl: string;
  lessonUrl: string;
  startSeconds: number;
};

export type PublicCourseResult = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  category: string;
  language: string;
  priceCents: number | null;
  courseUrl: string;
  links: { code: string; titleAndCode: string; title: string };
  url: string;
  hasYoutubeVideos: boolean;
  videos: PublicCourseVideo[];
};

export type PublicCourseSearchResult = {
  courses: PublicCourseResult[];
  total: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
};

function youtubeEmbedUrl(videoId: string, startSeconds: number) {
  const query = startSeconds > 0 ? `?start=${startSeconds}` : "";
  return `https://www.youtube-nocookie.com/embed/${videoId}${query}`;
}

function courseResult(course: PublicCourse, origin: string, videos: PublicCourseVideo[]): PublicCourseResult {
  const slug = publicCourseSlug(course);
  const variants = courseLinkSlugs(course);
  const link = courseUrl(origin, slug);
  return {
    id: course.id,
    slug,
    title: course.title,
    summary: course.summary,
    description: course.description,
    category: course.category,
    language: course.language,
    priceCents: course.priceCents,
    courseUrl: link,
    links: { code: courseUrl(origin, variants.code), titleAndCode: courseUrl(origin, variants.titleAndCode), title: link },
    url: link,
    hasYoutubeVideos: videos.length > 0,
    videos,
  };
}

function publicVideos(course: PublicCourse, publication: DraftRecord["publication"], origin: string): PublicCourseVideo[] {
  if (!publication) return [];
  const parsed = publicationSchema.parse(publication);
  const videos: PublicCourseVideo[] = [];
  for (const lesson of parsed.snapshot.lessons) {
    for (const block of lesson.blocks) {
      if (block.type !== "video" || block.mediaId) continue;
      const source = videoSource(block.url);
      if (source?.provider !== "youtube") continue;
      videos.push({
        id: block.id,
        title: block.title,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        url: block.url,
        videoId: source.videoId,
        embedUrl: youtubeEmbedUrl(source.videoId, source.start),
        lessonUrl: `${courseUrl(origin, publicCourseSlug(course))}/vorschau/${encodeURIComponent(lesson.id)}`,
        startSeconds: source.start,
      });
    }
  }
  return videos;
}

async function snapshotsFor(courses: PublicCourse[]) {
  if (courses.length === 0 || process.env.CATALOG_MODE === "demo") return new Map<string, DraftRecord["publication"]>();
  const db = await getSwDatabase();
  const rows = await db.collection<DraftRecord>("sw_course_drafts").find(
    { _id: { $in: courses.map((course) => course.id) }, "publication.status": "published" },
    { projection: { _id: 1, publication: 1 } },
  ).toArray();
  return new Map(rows.map((row) => [row._id, row.publication]));
}

export async function searchPublicCourses(input: PublicCourseSearch): Promise<PublicCourseSearchResult> {
  const first = await getCatalog({ title: input.title, hasYoutube: input.hasYoutube, language: input.language, sort: "title", offset: input.offset });
  if (first.mode === "unavailable") throw new Error("CATALOG_UNAVAILABLE");

  let courses: PublicCourse[] = [];
  let total = first.total ?? first.courses.length;
  let hasMore = first.nextOffset !== null && first.nextOffset !== undefined;
  if (first.mode === "demo") {
    const sorted = [...first.courses].sort((a, b) => a.title.localeCompare(b.title, input.language));
    total = sorted.length;
    courses = sorted.slice(input.offset, input.offset + input.limit);
    hasMore = input.offset + input.limit < total;
  } else {
    courses = [...first.courses];
    let nextOffset = first.nextOffset;
    while (courses.length < input.limit && nextOffset !== null && nextOffset !== undefined) {
      const page = await getCatalog({ title: input.title, hasYoutube: input.hasYoutube, language: input.language, sort: "title", offset: nextOffset });
      if (page.mode === "unavailable") throw new Error("CATALOG_UNAVAILABLE");
      if (page.mode !== "live" || page.courses.length === 0) break;
      courses.push(...page.courses);
      nextOffset = page.nextOffset;
      hasMore = nextOffset !== null && nextOffset !== undefined;
    }
    courses = courses.slice(0, input.limit);
  }

  const snapshots = await snapshotsFor(courses);
  const origin = siteOrigin();
  const results = courses.map((course) => courseResult(course, origin, publicVideos(course, snapshots.get(course.id), origin)));
  return { courses: results, total, offset: input.offset, limit: input.limit, nextOffset: hasMore ? input.offset + results.length : null };
}
