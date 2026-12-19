import { createHash, randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { courseEvaluationSchema, defaultEvaluationForm, evaluationFormReady, evaluationFormSchema, evaluationInputSchema, EvaluationError, validEvaluationAnswers, type CourseEvaluation, type EvaluationInput, type EvaluationResponse, type EvaluationStatus } from "../domain/course-evaluation";
import { readLearningCourse } from "./learning";

export function evaluationResponse(row: CourseEvaluation): EvaluationResponse {
  return { id: row._id, version: row.version, answers: row.answers, updatedAt: row.updatedAt.toISOString() };
}
async function context(db: Db, userId: string, slug: string) {
  const course = await readLearningCourse(db, userId, slug);
  const defaultLocale = course.publication.snapshot.language;
  const form = evaluationFormSchema.parse(course.publication.snapshot.feedbackForm ?? defaultEvaluationForm(defaultLocale));
  // Preserve the original default form ID so existing responses remain accessible.
  const fingerprint = course.publication.snapshot.feedbackForm ? form : { ...form, questions: form.questions.map(question => ({ ...question, required: question.type === "scale" })) };
  const formId = createHash("sha256").update(JSON.stringify(fingerprint)).digest("hex");
  return { course, form, formId, eligible: course.dto.percent === 100 };
}
export async function readCourseEvaluation(db: Db, userId: string, slug: string): Promise<EvaluationStatus> {
  const { course, form, formId, eligible } = await context(db, userId, slug);
  const row = await db.collection<CourseEvaluation>("sw_course_evaluations").findOne({ userId, courseId: course.id, formId });
  return { eligible, form, formId, response: row ? evaluationResponse(courseEvaluationSchema.parse(row)) : null };
}
export async function saveCourseEvaluation(db: Db, userId: string, slug: string, input: EvaluationInput): Promise<EvaluationResponse> {
  const value = evaluationInputSchema.parse(input);
  const { course, form, formId, eligible } = await context(db, userId, slug);
  if (!eligible) throw new EvaluationError(403, "Das Abschlussfeedback ist nach dem Bearbeiten aller Lektionen verfügbar.");
  if (!form.enabled || !evaluationFormReady(form)) throw new EvaluationError(403, "Das Feedbackformular ist derzeit nicht verfügbar.");
  if (value.formId !== formId) throw new EvaluationError(409, "Das Formular wurde geändert. Lade den aktuellen Stand und prüfe deine Antworten.");
  if (!validEvaluationAnswers(form, value.answers)) throw new EvaluationError(400, "Bitte wähle gültige Antworten.");
  const collection = db.collection<CourseEvaluation>("sw_course_evaluations");
  await collection.createIndex({ courseId: 1, userId: 1, formId: 1 }, { unique: true });
  await collection.createIndex({ creatorId: 1, createdAt: -1 });
  const now = new Date();
  try {
    const row = await collection.findOneAndUpdate({ courseId: course.id, userId, formId, version: value.version }, {
      $set: { answers: value.answers, updatedAt: now },
      $setOnInsert: { _id: randomUUID(), creatorId: course.publication.creatorId, form, publicationVersion: course.publication.version, createdAt: now },
      $inc: { version: 1 },
    }, { upsert: value.version === 0, returnDocument: "after" });
    if (!row) throw new EvaluationError(409, "Dein Feedback wurde inzwischen geändert. Lade den aktuellen Stand, bevor du erneut speicherst.");
    return evaluationResponse(courseEvaluationSchema.parse(row));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) throw new EvaluationError(409, "Dein Feedback wurde inzwischen gespeichert. Lade den aktuellen Stand.");
    throw error;
  }
}
