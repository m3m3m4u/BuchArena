import type { DraftLesson } from "../domain/local-draft";
import { lessonSequence } from "../domain/lesson-sequence";
import { questionSummaryPrompt } from "../domain/quiz";
import { isLessonCompleted, lessonContentHash, shouldAutoCompleteAfterQuiz } from "./lesson-completion";
import type { Db } from "mongodb";
import { enrollmentSchema, lessonProgressSchema, type Enrollment, type LessonProgress } from "../domain/schemas";
import { publicationSchema, type Publication } from "../domain/publication";
import { progressSummary, type LearningCourse, type LearningLesson, type LearningProgress, type LearningSummary, type ProgressUpdate } from "../domain/learning";
import type { DraftRecord } from "./drafts";
import { gradeFreeText } from "../grade-free-text";
import { applyAiAssessment, applyQuizAction, learningQuizDto, learningQuizState, QuizAnswerError, type QuizAction } from "../domain/learning-quiz";
import { reviewSummary } from "../domain/review";
import { listQuerySchema, escapedSearch, type ListQuery } from "../domain/list-query";
import { activeCourseFilter, activeCreatorStages, creatorIsActive } from "./moderation";
import { reportQuestionProblem } from "./course-feedback";

export class LearningError extends Error {
  constructor(public status: 400 | 403 | 404 | 409 | 429 | 503) { super("LEARNING_REQUEST_FAILED"); }
}

export async function ensureLearningIndexes(db: Db) {
  const collection = db.collection<LessonProgress>("sw_lesson_progress");
  await collection.createIndex({ userId: 1, courseId: 1, lessonId: 1 }, { unique: true });
  // Imported/copied courses may reuse lesson UUIDs. Replace the old constraint
  // only after the new index exists; no progress documents are changed.
  for (const index of await collection.listIndexes().toArray()) {
    if (index.unique && index.name && Object.keys(index.key).join(",") === "userId,lessonId" && index.key.userId === 1 && index.key.lessonId === 1) {
      try { await collection.dropIndex(index.name); }
      catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === 27)) throw error; }
    }
  }
}

async function published(db: Db, query: { _id: string } | { "publication.slug": string }) {
  const record = await db.collection<DraftRecord>("sw_course_drafts").findOne({ ...query, ...activeCourseFilter, "publication.status": "published" }, { projection: { publication: 1 } });
  if (!record) throw new LearningError(404);
  const publication = publicationSchema.parse(record.publication);
  if (!await creatorIsActive(db, publication.creatorId)) throw new LearningError(404);
  return { id: record._id, publication };
}

function progressDto(value: LessonProgress | null | undefined, lesson: DraftLesson): LearningProgress {
  return { version: value?.version ?? 0, completed: isLessonCompleted(value, lesson), videoPositions: value?.videoPositions ?? {} };
}

async function courseDto(db: Db, userId: string, id: string, publication: Publication): Promise<LearningCourse> {
  const lessons = publication.snapshot.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title }));
  const ids = lessons.map((lesson) => lesson.id);
  const progress = await db.collection<LessonProgress>("sw_lesson_progress").find({ userId, courseId: id, lessonId: { $in: ids } }).sort({ updatedAt: -1 }).toArray();
  let weakCount = 0; let reviewDueCount = 0; let reviewLessonId: string | null = null; const reviewDates: string[] = [];
  for (const lesson of publication.snapshot.lessons) {
    const row = progress.find((item) => item.lessonId === lesson.id);
    const quiz = row ? lessonProgressSchema.parse(row).quiz : undefined;
    if (!quiz || quiz.publicationVersion !== publication.version) continue;
    const review = reviewSummary(lesson.questions.map((question) => question.id), quiz.mastery);
    weakCount += review.weakIds.length; reviewDueCount += review.dueIds.length;
    if (!reviewLessonId && (review.weakIds.length || review.dueIds.length)) reviewLessonId = lesson.id;
    if (review.nextDueAt) reviewDates.push(review.nextDueAt);
  }
  return { id, slug: publication.slug, title: publication.snapshot.title, publicationVersion: publication.version, lessons,
    weakCount, reviewDueCount, reviewLessonId, nextReviewAt: reviewDates.sort()[0] ?? null,
    ...progressSummary(ids, progress.filter((row) => { const lesson = publication.snapshot.lessons.find((lesson) => lesson.id === row.lessonId); return lesson && isLessonCompleted(row, lesson); }).map((row) => row.lessonId), progress[0]?.lessonId) };
}

export async function getEnrollment(db: Db, userId: string, id: string): Promise<LearningCourse | null> {
  const course = await published(db, { _id: id });
  const enrollment = await db.collection<Enrollment>("sw_enrollments").findOne({ userId, courseId: id });
  if (!enrollment) return null;
  enrollmentSchema.parse(enrollment);
  return courseDto(db, userId, id, course.publication);
}

/** Only an authoritative free publication can grant a new free enrollment. */
export async function enrollFree(db: Db, userId: string, id: string): Promise<LearningCourse> {
  const course = await published(db, { _id: id });
  const collection = db.collection<Enrollment>("sw_enrollments");
  if ((course.publication.snapshot.priceCents ?? 0) > 0) {
    if (await collection.findOne({ userId, courseId: id })) return courseDto(db, userId, id, course.publication);
    throw new LearningError(403);
  }
  await collection.createIndex({ userId: 1, courseId: 1 }, { unique: true });
  await ensureLearningIndexes(db);
  const now = new Date();
  const enrollment = enrollmentSchema.parse({ _id: crypto.randomUUID(), userId, courseId: id, source: "free", completedLessonIds: [], createdAt: now, updatedAt: now });
  try { await collection.updateOne({ userId, courseId: id }, { $setOnInsert: enrollment }, { upsert: true }); }
  catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error; }
  return courseDto(db, userId, id, course.publication);
}

export async function listLearningPage(db: Db, userId: string, query: ListQuery = listQuerySchema.parse({})) {
  const [selection] = await db.collection<Enrollment>("sw_enrollments").aggregate<{ page: { courseId: string }[]; total: { value: number }[] }>([
    { $match: { userId } },
    { $lookup: { from: "sw_course_drafts", localField: "courseId", foreignField: "_id", pipeline: [{ $match: { ...activeCourseFilter, "publication.status": "published" } }, ...activeCreatorStages(), { $project: { title: "$publication.snapshot.title" } }], as: "course" } },
    { $match: { "course.0": { $exists: true }, ...(query.q ? { "course.title": { $regex: escapedSearch(query.q), $options: "i" } } : {}) } },
    { $facet: { page: [{ $sort: { updatedAt: -1, _id: -1 } }, { $skip: query.offset }, { $limit: query.limit }, { $project: { courseId: 1 } }], total: [{ $count: "value" }] } },
  ]).toArray();
  const ids = (selection?.page ?? []).map(row => row.courseId);
  const records = await db.collection<DraftRecord>("sw_course_drafts").find({ _id: { $in: ids }, ...activeCourseFilter, "publication.status": "published" }, { projection: { publication: 1 } }).toArray();
  const courses: LearningSummary[] = await Promise.all(records.sort((a, b) => ids.indexOf(a._id) - ids.indexOf(b._id)).map(async (row) => {
    const course = await courseDto(db, userId, row._id, publicationSchema.parse(row.publication));
    return { id: course.id, slug: course.slug, title: course.title, totalLessons: course.totalLessons, completedLessonIds: course.completedLessonIds, nextLessonId: course.nextLessonId, percent: course.percent, weakCount: course.weakCount, reviewDueCount: course.reviewDueCount, reviewLessonId: course.reviewLessonId, nextReviewAt: course.nextReviewAt };
  }));
  const total = selection?.total[0]?.value ?? 0;
  return { courses, total, nextOffset: query.offset + ids.length < total ? query.offset + ids.length : null };
}
export async function listLearningCourses(db: Db, userId: string): Promise<LearningSummary[]> { return (await listLearningPage(db, userId)).courses; }

export async function readLearningCourse(db: Db, userId: string, slug: string) {
  const course = await published(db, { "publication.slug": slug });
  if (!(await db.collection<Enrollment>("sw_enrollments").findOne({ userId, courseId: course.id }))) throw new LearningError(403);
  return { ...course, dto: await courseDto(db, userId, course.id, course.publication) };
}

export async function readLearningLesson(db: Db, userId: string, slug: string, lessonId: string): Promise<LearningLesson> {
  const course = await readLearningCourse(db, userId, slug);
  const lesson = course.publication.snapshot.lessons.find((lesson) => lesson.id === lessonId);
  if (!lesson) throw new LearningError(404);
  const row = await db.collection<LessonProgress>("sw_lesson_progress").findOne({ userId, courseId: course.id, lessonId });
  const validVideoIds = new Set(lesson.blocks.filter((block) => block.type === "video").map((block) => block.id));
  const progress = progressDto(row ? lessonProgressSchema.parse(row) : null, lesson);
  progress.videoPositions = Object.fromEntries(Object.entries(progress.videoPositions).filter(([id]) => validVideoIds.has(id)));
  const savedQuiz = row ? lessonProgressSchema.parse(row).quiz : undefined;
  return { course: course.dto, lesson: { id: lesson.id, title: lesson.title, blocks: lesson.blocks, hasQuestions: lesson.questions.length > 0, sequence: lessonSequence(lesson) }, glossary: course.publication.snapshot.glossary.map(({ term, definition }) => ({ term, definition })), progress,
    quiz: learningQuizDto(lesson.questions, learningQuizState(lesson.questions, course.publication.version, savedQuiz), Boolean(savedQuiz && savedQuiz.publicationVersion !== course.publication.version), true) };
}

export async function saveLearningQuiz(db: Db, userId: string, slug: string, lessonId: string, input: QuizAction) {
  const course = await readLearningCourse(db, userId, slug);
  if (course.publication.version !== input.publicationVersion) throw new LearningError(409);
  const lesson = course.publication.snapshot.lessons.find((lesson) => lesson.id === lessonId);
  if (!lesson || !lesson.questions.length) throw new LearningError(404);
  const collection = db.collection<LessonProgress>("sw_lesson_progress");
  const existing = await collection.findOne({ userId, courseId: course.id, lessonId });
  if ((existing?.version ?? 0) !== input.version) throw new LearningError(409);
  const previousState = learningQuizState(lesson.questions, course.publication.version, existing ? lessonProgressSchema.parse(existing).quiz : undefined);
  let quiz;
  try {
    const state = previousState;
    if (input.action === "aiGrade") {
      const question = lesson.questions.find(q => q.id === input.questionId);
      const saved = state.answers[input.questionId];
      if (question?.type !== "freeText" || state.state.active[0] !== question.id || state.state.phase !== "answer" ||
          saved?.round !== state.state.round || saved.grade !== "ungraded") throw new LearningError(400);
      const assessment = await gradeFreeText(userId, question, saved.answer);
      if (assessment === "limited") throw new LearningError(429);
      if (!assessment) throw new LearningError(503);
      quiz = applyAiAssessment(state, question.id, assessment);
    } else {
      quiz = applyQuizAction(lesson.questions, state, input);
    }
  }
  catch (error) { if (error instanceof QuizAnswerError) throw new LearningError(400); throw error; }
  if (input.action === "skip") {
    // Deliver the report before granting the exception. A failed delivery cannot skip a task.
    const question = lesson.questions.find(question => question.id === input.questionId)!;
    await reportQuestionProblem(db, { userId, courseId: course.id, creatorId: course.publication.creatorId, lessonId }, `${input.publicationVersion}_${input.questionId}_${input.version}`, {
      questionId: question.id, prompt: questionSummaryPrompt(question), publicationVersion: input.publicationVersion, ...quiz.problems![question.id],
    });
  }
  const autoComplete = shouldAutoCompleteAfterQuiz(previousState.state.phase, quiz.state.phase, lesson);
  const now = new Date();
  try {
    const saved = await collection.findOneAndUpdate({ userId, courseId: course.id, lessonId, version: input.version }, {
      $set: { quiz, ...(autoComplete ? { completed: true, completedContentHash: lessonContentHash(lesson) } : {}), updatedAt: now },
      $setOnInsert: { _id: crypto.randomUUID(), userId, courseId: course.id, lessonId, ...(autoComplete ? {} : { completed: false }), videoPositions: {}, quizStates: {}, createdAt: now }, $inc: { version: 1 },
    }, { upsert: input.version === 0, returnDocument: "after" });
    if (!saved) throw new LearningError(409);
    return { progress: progressDto(lessonProgressSchema.parse(saved), lesson), quiz: learningQuizDto(lesson.questions, quiz, false, true) };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) throw new LearningError(409);
    throw error;
  }
}

export async function saveLearningProgress(db: Db, userId: string, slug: string, lessonId: string, input: ProgressUpdate) {
  const course = await readLearningCourse(db, userId, slug);
  if (course.publication.version !== input.publicationVersion) throw new LearningError(409);
  const lesson = course.publication.snapshot.lessons.find((lesson) => lesson.id === lessonId);
  if (!lesson) throw new LearningError(404);
  const videoIds = new Set(lesson.blocks.filter((block) => block.type === "video").map((block) => block.id));
  if (Object.keys(input.videoPositions ?? {}).some((id) => !videoIds.has(id))) throw new LearningError(400);
  const collection = db.collection<LessonProgress>("sw_lesson_progress");
  const existing = await collection.findOne({ userId, courseId: course.id, lessonId });
  if ((existing?.version ?? 0) !== input.version) throw new LearningError(409);
  if (input.completed === true && lesson.questions.length) {
    const quiz = learningQuizState(lesson.questions, course.publication.version, existing ? lessonProgressSchema.parse(existing).quiz : undefined);
    if (quiz.state.phase === "deferred" || quiz.state.deferred?.length) throw new LearningError(400);
  }
  const now = new Date();
  const videoPositions = Object.fromEntries(Object.entries({ ...existing?.videoPositions, ...input.videoPositions }).filter(([id]) => videoIds.has(id)));
  try {
    const saved = await collection.findOneAndUpdate({ userId, courseId: course.id, lessonId, version: input.version }, {
      $set: { completed: input.completed ?? existing?.completed ?? false, ...(input.completed === true ? { completedContentHash: lessonContentHash(lesson) } : {}), videoPositions, updatedAt: now },
      ...(input.completed === false ? { $unset: { completedContentHash: "" as const } } : {}),
      $setOnInsert: { _id: crypto.randomUUID(), userId, courseId: course.id, lessonId, quizStates: {}, createdAt: now }, $inc: { version: 1 },
    }, { upsert: input.version === 0, returnDocument: "after" });
    if (!saved) throw new LearningError(409);
    return progressDto(lessonProgressSchema.parse(saved), lesson);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) throw new LearningError(409);
    throw error;
  }
}
