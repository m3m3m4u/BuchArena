import type { Db } from "mongodb";
import { hasPermission, type Actor } from "../domain/access";
import { AuthorDataError } from "../domain/author-report";
import { courseFeedbackSchema, type CourseFeedback, type FeedbackInput, type FeedbackReply, type FeedbackDto } from "../domain/course-feedback";
import { publicationSchema } from "../domain/publication";
import type { Enrollment } from "../domain/schemas";
import type { DraftRecord } from "./drafts";
import { authorCreatorId } from "./author-access";
import { activeCourseFilter, creatorIsActive } from "./moderation";

export function feedbackDto(row: CourseFeedback): FeedbackDto {
  return { id: row._id, courseId: row.courseId, lessonId: row.lessonId, category: row.category, rating: row.rating, message: row.message, questionReports: row.questionReports, status: row.status, version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), reply: row.reply ? { message: row.reply.message, updatedAt: row.reply.updatedAt.toISOString() } : null };
}

/** Preserve general feedback and replies; retries of the same skip produce one report. */
export async function reportQuestionProblem(db: Db, context: { userId: string; courseId: string; creatorId: string; lessonId: string }, key: string, report: NonNullable<CourseFeedback["questionReports"]>[string]) {
  const collection = db.collection<CourseFeedback>("sw_course_feedback");
  await collection.createIndex({ courseId: 1, userId: 1, lessonId: 1 }, { unique: true });
  const identity = { userId: context.userId, courseId: context.courseId, lessonId: context.lessonId };
  const now = new Date();
  try {
    await collection.updateOne(identity, { $setOnInsert: { ...context, _id: crypto.randomUUID(), category: "issue", rating: null, message: "Probleme bei Aufgaben dieser Lektion.", reply: null, status: "new", version: 1, createdAt: now, updatedAt: now } }, { upsert: true });
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
  }
  await collection.updateOne({ ...identity, [`questionReports.${key}`]: { $exists: false } }, {
    $set: { [`questionReports.${key}`]: report, category: "issue", status: "new", updatedAt: now }, $inc: { version: 1 },
  });
}
async function enrolledCourse(db: Db, actor: Actor, courseId: string, lessonId: string | null) {
  if (!hasPermission(actor, "learn") || !await db.collection<Enrollment>("sw_enrollments").findOne({ userId: actor.userId, courseId })) throw new AuthorDataError(403);
  const row = await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: courseId, ...activeCourseFilter, publication: { $exists: true } }, { projection: { publication: 1 } });
  if (!row) throw new AuthorDataError(404);
  const publication = publicationSchema.parse(row.publication);
  if (!await creatorIsActive(db, publication.creatorId)) throw new AuthorDataError(404);
  if (lessonId && !publication.snapshot.lessons.some(lesson => lesson.id === lessonId)) throw new AuthorDataError(404);
  return publication;
}
export async function readCourseFeedback(db: Db, actor: Actor, courseId: string, lessonId: string | null) {
  await enrolledCourse(db, actor, courseId, lessonId);
  const row = await db.collection<CourseFeedback>("sw_course_feedback").findOne({ courseId, userId: actor.userId, lessonId });
  return row ? feedbackDto(courseFeedbackSchema.parse(row)) : null;
}
export async function saveCourseFeedback(db: Db, actor: Actor, courseId: string, input: FeedbackInput) {
  const publication = await enrolledCourse(db, actor, courseId, input.lessonId);
  const collection = db.collection<CourseFeedback>("sw_course_feedback");
  await collection.createIndex({ courseId: 1, userId: 1, lessonId: 1 }, { unique: true });
  const now = new Date();
  try {
    const row = await collection.findOneAndUpdate({ courseId, userId: actor.userId, lessonId: input.lessonId, version: input.version }, {
      $set: { category: input.category, rating: input.rating, message: input.message, status: "new", updatedAt: now },
      $setOnInsert: { _id: crypto.randomUUID(), creatorId: publication.creatorId, courseId, userId: actor.userId, lessonId: input.lessonId, reply: null, createdAt: now },
      $inc: { version: 1 },
    }, { upsert: input.version === 0, returnDocument: "after" });
    if (!row) throw new AuthorDataError(409);
    return feedbackDto(courseFeedbackSchema.parse(row));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) throw new AuthorDataError(409);
    throw error;
  }
}
export async function replyToCourseFeedback(db: Db, actor: Actor, id: string, input: FeedbackReply) {
  const creatorId = await authorCreatorId(db, actor);
  const collection = db.collection<CourseFeedback>("sw_course_feedback");
  const feedback = await collection.findOne({ _id: id, creatorId });
  if (!feedback || !await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: feedback.courseId, ownerUserId: actor.userId, "publication.creatorId": creatorId }, { projection: { _id: 1 } })) throw new AuthorDataError(404);
  const now = new Date();
  const row = await collection.findOneAndUpdate({ _id: id, creatorId, version: input.version }, { $set: { status: input.status, reply: input.reply ? { message: input.reply, updatedAt: now } : null, updatedAt: now }, $inc: { version: 1 } }, { returnDocument: "after" });
  if (!row) throw new AuthorDataError(409);
  return feedbackDto(courseFeedbackSchema.parse(row));
}
