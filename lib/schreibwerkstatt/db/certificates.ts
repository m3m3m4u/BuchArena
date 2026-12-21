import type { Db } from "mongodb";
import { randomBytes, randomUUID } from "node:crypto";
import { certificateSchema, type Certificate } from "../domain/certificate";
import { lessonProgressSchema, type LessonProgress, type User, type Creator } from "../domain/schemas";
import { readLearningCourse, LearningError } from "./learning";
import { isLessonCompleted } from "./lesson-completion";
export async function certificateStatus(db: Db, userId: string, slug: string) {
  const course = await readLearningCourse(db, userId, slug);
  const lessons = course.publication.snapshot.lessons;
  const rows = await db.collection<LessonProgress>("sw_lesson_progress").find({ userId, courseId: course.id }).toArray();
  const progress = new Map(rows.map((row) => { const parsed = lessonProgressSchema.parse(row); return [parsed.lessonId, parsed]; }));
  const eligible = lessons.length > 0 && lessons.every((lesson) => {
    const row = progress.get(lesson.id);
    if (!isLessonCompleted(row, lesson)) return false;
    if (!row) return false;
    if (!lesson.questions.length) return true;
    const quiz = row.quiz;
    return quiz?.publicationVersion === course.publication.version && !quiz.state.deferred?.length && lesson.questions.every((question) => {
      if (quiz.state.skipped?.includes(question.id)) return false;
      const mastery = quiz.mastery[question.id];
      if (question.type === "freeText" && (!mastery?.aiVerified || quiz.answers[question.id]?.grade === "ungraded")) return false;
      return mastery ? mastery.lastResult === "correct" && !mastery.needsPractice : quiz.state.phase === "complete" && !quiz.selection && quiz.state.passed.includes(question.id);
    });
  });
  const certificate = await db.collection<Certificate>("sw_certificates").findOne({ userId, courseId: course.id, publicationVersion: course.publication.version, active: true, revokedAt: { $exists: false } });
  return { course, eligible, certificate: certificate ? certificateSchema.parse(certificate) : null, lessonCount: lessons.length, questionCount: lessons.reduce((count, lesson) => count + lesson.questions.length, 0) };
}
export function certificateDto(row: Certificate) { return { id: row._id, token: row.token, courseTitle: row.courseTitle, issuedAt: row.issuedAt.toISOString(), revoked: Boolean(row.revokedAt) || !row.active }; }
export async function issueCertificate(db: Db, userId: string, slug: string) {
  const status = await certificateStatus(db, userId, slug);
  if (status.certificate) return status.certificate;
  if (!status.eligible) throw new LearningError(403);
  const user = await db.collection<User>("sw_users").findOne({ _id: userId });
  const creator = await db.collection<Creator>("sw_creators").findOne({ _id: status.course.publication.creatorId });
  if (!user || !creator) throw new LearningError(404);
  const certificate = certificateSchema.parse({ _id: randomUUID(), userId, courseId: status.course.id, publicationVersion: status.course.publication.version, token: randomBytes(32).toString("base64url"), courseSlug: slug, courseTitle: status.course.publication.snapshot.title, creatorName: creator.name, participantName: user.name, lessonCount: status.lessonCount, questionCount: status.questionCount, allQuestionsVerified: true, issuedAt: new Date() });
  const collection = db.collection<Certificate>("sw_certificates");
  await collection.createIndex({ userId: 1, courseId: 1, publicationVersion: 1 }, { unique: true, partialFilterExpression: { active: true } });
  await collection.createIndex({ token: 1 }, { unique: true });
  try { await collection.insertOne(certificate); return certificate; }
  catch (error) { if (error && typeof error === "object" && "code" in error && error.code === 11000) { const existing = await collection.findOne({ userId, courseId: certificate.courseId, publicationVersion: certificate.publicationVersion, active: true, revokedAt: { $exists: false } }); if (existing) return certificateSchema.parse(existing); } throw error; }
}
