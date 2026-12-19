import type { Db } from "mongodb";
import type { LocalDraft } from "../domain/local-draft";
import type { Creator, Media, Enrollment } from "../domain/schemas";
import type { LessonInput } from "../domain/lesson-input";
import { questionMediaItems } from "../domain/quiz";
import { extractRichTextMediaIds } from "../domain/rich-text";
import { publicationSchema } from "../domain/publication";
import type { DraftRecord } from "./drafts";
import { activeCourseFilter, creatorIsActive } from "./moderation";

export async function ownsDraftMedia(db: Db, userId: string, draft: LocalDraft): Promise<boolean> {
  const references = draft.lessons.flatMap((lesson) => lesson.blocks.filter((block) => block.type !== "richText" && block.mediaId));
  const richTextMediaIds = draft.lessons.flatMap((lesson) => lesson.blocks.flatMap((block) => block.type === "richText" ? extractRichTextMediaIds(block.document) : []));
  const questionMedia = draft.lessons.flatMap((lesson) => lesson.questions.flatMap((question) => questionMediaItems(question).filter((item) => item.mediaId)));
  const ids = [...new Set([...questionMedia.flatMap((item) => item.mediaId ? [item.mediaId] : []), ...references.flatMap((block) => block.type !== "richText" && block.mediaId ? [block.mediaId] : []), ...richTextMediaIds, ...(draft.coverMediaId ? [draft.coverMediaId] : [])])];
  if (!ids.length) return true;
  const creator = await db.collection<Creator>("sw_creators").findOne({ userId }, { projection: { _id: 1 } });
  if (!creator) return false;
  const media = await db.collection<Media>("sw_media").find({ _id: { $in: ids }, creatorId: creator._id }).toArray();
  return questionMedia.every((reference) => media.some((item) => matchesQuestionMedia(reference, item))) && references.every((block) => media.some((item) => matches(block, item))) && richTextMediaIds.every((id) => media.some((item) => item._id === id && item.kind === "image")) && (!draft.coverMediaId || media.some((item) => item._id === draft.coverMediaId && item.kind === "image"));
}

function matches(block: LessonInput, media: Media) {
  return block.type !== "richText" && block.mediaId === media._id && (block.type === "pdf" ? media.kind === "download" && media.mimeType === "application/pdf" : block.type === media.kind);
}

function matchesQuestionMedia(reference: NonNullable<LocalDraft["lessons"][number]["questions"][number]["media"]>, media: Media) {
  return reference.mediaId === media._id && (reference.type === "image" ? media.kind === "image" : media.kind === "download" && media.mimeType === "audio/mpeg");
}

async function isCourseMedia(db: Db, media: Media, userId?: string): Promise<boolean> {
  if (!await creatorIsActive(db, media.creatorId)) return false;
  const questionFilter = {
    ...(userId ? {} : { isPreview: true }),
    $or: [
      { questions: { $elemMatch: { "media.mediaId": media._id } } },
      { questions: { $elemMatch: { "options.media.mediaId": media._id } } },
      { questions: { $elemMatch: { "pairs.leftMedia.mediaId": media._id } } },
      { questions: { $elemMatch: { "pairs.rightMedia.mediaId": media._id } } },
    ],
  };
  const rows = db.collection<DraftRecord>("sw_course_drafts").find({
    ...activeCourseFilter, "publication.status": "published", "publication.creatorId": media.creatorId,
    $or: [
      { "publication.snapshot.lessons": { $elemMatch: { ...(userId ? {} : { isPreview: true }), blocks: { $elemMatch: { mediaId: media._id } } } } },
      { "publication.snapshot.lessons": { $elemMatch: questionFilter } },
      { "publication.snapshot.chapters": { $elemMatch: { lessons: { $elemMatch: questionFilter } } } },
      // Published version-4 snapshots remain readable until explicitly republished.
      { "publication.snapshot.chapters": { $elemMatch: { lessons: { $elemMatch: { ...(userId ? {} : { isPreview: true }), blocks: { $elemMatch: { mediaId: media._id } } } } } } },
      ...(media.kind === "image" ? [
        { "publication.snapshot.lessons": { $elemMatch: { ...(userId ? {} : { isPreview: true }), blocks: { $elemMatch: { type: "richText" } } } } },
        { "publication.snapshot.chapters": { $elemMatch: { lessons: { $elemMatch: { ...(userId ? {} : { isPreview: true }), blocks: { $elemMatch: { type: "richText" } } } } } } },
      ] : []),
    ],
  }, { projection: { publication: 1 } });
  for await (const row of rows) {
    const result = publicationSchema.safeParse(row.publication);
    if (!result.success || !result.data.snapshot.lessons.some((lesson) => (userId || lesson.isPreview) && (lesson.blocks.some((block) => matches(block, media) || (media.kind === "image" && block.type === "richText" && extractRichTextMediaIds(block.document).includes(media._id))) || lesson.questions.some((question) => questionMediaItems(question).some((reference) => matchesQuestionMedia(reference, media)))))) continue;
    if (!userId || await db.collection<Enrollment>("sw_enrollments").findOne({ userId, courseId: row._id })) return true;
  }
  return false;
}
export const isPreviewMedia = (db: Db, media: Media) => isCourseMedia(db, media);
export const isEnrolledMedia = (db: Db, media: Media, userId: string) => isCourseMedia(db, media, userId);
export async function isPublicBranding(db: Db, media: Media) {
  if (media.kind !== "image") return false;
  if (!await creatorIsActive(db, media.creatorId)) return false;
  if (await db.collection<Creator>("sw_creators").findOne({ _id: media.creatorId, logoMediaId: media._id })) return true;
  return Boolean(await db.collection<DraftRecord>("sw_course_drafts").findOne({ ...activeCourseFilter, "publication.status": "published", "publication.creatorId": media.creatorId, "publication.snapshot.coverMediaId": media._id }));
}
