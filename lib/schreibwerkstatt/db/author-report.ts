import type { Db, Filter } from "mongodb";
import type { Actor } from "../domain/access";
import { AuthorDataError, authorSaleSchema, csvDocument, reportDateRange, type AuthorReportQuery, type AuthorSale, type AuthorCourse, type AuthorSummary, type ParticipantRow, type SaleRow } from "../domain/author-report";
import { courseFeedbackSchema, type CourseFeedback, type AuthorFeedbackRow } from "../domain/course-feedback";
import { enrollmentSchema, type Enrollment, type LessonProgress, type User } from "../domain/schemas";
import { authorCourses } from "./author-access";
import { isLessonCompleted } from "./lesson-completion";
import { feedbackDto } from "./course-feedback";
import { courseEvaluationSchema, type CourseEvaluation, type AuthorEvaluationRow } from "../domain/course-evaluation";
import type { AuthorEvaluationSummary } from "../domain/evaluation-summary";
import type { CreatorPayoutOverview } from "../domain/creator-payouts";
import { readAuthorShareTotal, readCreatorPayoutOverview, readSaleSplitsByIds, type SaleRevenueShare } from "./creator-payouts";
import { readEvaluationSummary } from "./evaluation-summary";

const pageSize = 25;
async function scope(db: Db, actor: Actor, query: AuthorReportQuery) {
  const owned = await authorCourses(db, actor);
  if (query.courseId && !owned.courses.some(course => course.id === query.courseId)) throw new AuthorDataError(404);
  const courses = owned.courses.filter(course => !query.courseId || course.id === query.courseId);
  const ids = courses.map(course => course.id);
  const range = reportDateRange(query);
  return { ...owned, selectedCourses: courses, ids, range };
}
async function people(db: Db, ids: string[]) {
  const users = await db.collection<User>("sw_users").find({ _id: { $in: ids } }, { projection: { _id: 1, name: 1, email: 1, managedByUserId: 1 } }).toArray();
  return (id: string) => { const user = users.find(user => user._id === id); return { name: user?.name ?? "Gelöschtes Konto", email: user?.managedByUserId ? null : user?.email ?? null }; };
}
const emptySplit: SaleRevenueShare = { hasAffiliate: false, netCents: 0, retainedTaxCents: 0, authorShareCents: 0, affiliateShareCents: 0, platformShareCents: 0 };
function saleDto(row: AuthorSale, buyer: { name: string; email: string | null }, split: SaleRevenueShare): SaleRow {
  return { id: row._id, courseId: row.courseId, courseTitle: row.courseTitle, ...buyer, reference: row.reference, purchasedAt: row.purchasedAt.toISOString(), currency: row.currency, amountCents: row.amountCents, taxCents: row.taxCents, refundedCents: row.refundedCents, feeCents: row.feeCents, payoutCents: row.payoutCents, paymentStatus: row.paymentStatus, payoutStatus: row.payoutStatus, invoiceNumber: row.invoiceNumber, settlementReference: row.settlementReference, paidOutAt: row.paidOutAt?.toISOString() ?? null, ...split };
}
export type AuthorReport = {
  courses: AuthorCourse[]; summary: AuthorSummary; payoutOverview: CreatorPayoutOverview; page: number; pageSize: number; total: number;
  participants: ParticipantRow[]; sales: SaleRow[]; feedback: AuthorFeedbackRow[];
  evaluations: AuthorEvaluationRow[];
  evaluationSummary: AuthorEvaluationSummary[];
};
export async function readAuthorReport(db: Db, actor: Actor, query: AuthorReportQuery): Promise<AuthorReport> {
  const owned = await scope(db, actor, query);
  const { creatorId, ids, range } = owned;
  const enrollmentFilter: Filter<Enrollment> = { courseId: { $in: ids }, ...(range ? { createdAt: range } : {}) };
  const saleFilter: Filter<AuthorSale> = { creatorId, courseId: { $in: ids }, currency: "EUR", ...(range ? { purchasedAt: range } : {}) };
  const feedbackFilter: Filter<CourseFeedback> = { creatorId, courseId: { $in: ids }, ...(range ? { createdAt: range } : {}) };
  const [enrollments, newFeedback, financial, missing, authorShareCents, payoutOverview] = await Promise.all([
    db.collection<Enrollment>("sw_enrollments").countDocuments(enrollmentFilter),
    db.collection<CourseFeedback>("sw_course_feedback").countDocuments({ ...feedbackFilter, status: "new" }),
    db.collection<AuthorSale>("sw_sales").aggregate([ { $match: { ...saleFilter, paymentStatus: { $in: ["paid", "refunded"] } } }, { $group: {
      _id: null, paidSales: { $sum: 1 }, grossCents: { $sum: "$amountCents" }, refundedCents: { $sum: "$refundedCents" },
      feeCents: { $sum: { $ifNull: ["$feeCents", 0] } }, missingFees: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$feeCents", null] }, null] }, 1, 0] } },
      pendingPayoutCents: { $sum: { $cond: [{ $eq: ["$payoutStatus", "pending"] }, { $ifNull: ["$payoutCents", 0] }, 0] } },
      paidOutCents: { $sum: { $cond: [{ $eq: ["$payoutStatus", "paid"] }, { $ifNull: ["$payoutCents", 0] }, 0] } },
      missingPayouts: { $sum: { $cond: [{ $and: [{ $ne: ["$payoutStatus", "not_applicable"] }, { $eq: [{ $ifNull: ["$payoutCents", null] }, null] }] }, 1, 0] } },
    } } ]).toArray(),
    db.collection<Enrollment>("sw_enrollments").aggregate([{ $match: { ...enrollmentFilter, source: "purchase" } }, { $lookup: {
      from: "sw_sales", let: { user: "$userId", course: "$courseId" }, pipeline: [{ $match: { creatorId, paymentStatus: { $in: ["paid", "refunded"] }, $expr: { $and: [{ $eq: ["$userId", "$$user"] }, { $eq: ["$courseId", "$$course"] }] } } }, { $limit: 1 }, { $project: { _id: 1 } }], as: "payment",
    } }, { $match: { payment: { $size: 0 } } }, { $count: "value" }]).toArray(),
    readAuthorShareTotal(db, saleFilter),
    readCreatorPayoutOverview(db, creatorId),
  ]);
  const amounts = financial[0];
  const summary: AuthorSummary = { enrollments, newFeedback, paidSales: amounts?.paidSales ?? 0, grossCents: amounts?.grossCents ?? 0, refundedCents: amounts?.refundedCents ?? 0, authorShareCents, feeCents: amounts?.missingFees ? null : amounts?.feeCents ?? 0, pendingPayoutCents: amounts?.missingPayouts ? null : amounts?.pendingPayoutCents ?? 0, paidOutCents: amounts?.missingPayouts ? null : amounts?.paidOutCents ?? 0, missingPaymentData: missing[0]?.value ?? 0 };
  const result: AuthorReport = { courses: owned.courses.map(course => ({ id: course.id, title: course.publication.snapshot.title, slug: course.publication.slug, archived: course.publication.status === "archived", totalLessons: course.publication.snapshot.lessons.length })), summary, payoutOverview, page: query.page, pageSize, total: 0, participants: [], sales: [], feedback: [], evaluations: [], evaluationSummary: [] };
  const skip = (query.page - 1) * pageSize;
  if (query.view === "participants") {
    result.total = enrollments;
    const rows = (await db.collection<Enrollment>("sw_enrollments").find(enrollmentFilter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(pageSize).toArray()).map(row => enrollmentSchema.parse(row));
    const person = await people(db, rows.map(row => row.userId));
    const progress = rows.length ? await db.collection<LessonProgress>("sw_lesson_progress").find({ $or: rows.map(row => ({ userId: row.userId, courseId: row.courseId })) }, { projection: { userId: 1, courseId: 1, lessonId: 1, completed: 1, completedContentHash: 1, updatedAt: 1 } }).toArray() : [];
    result.participants = rows.map(row => {
      const course = owned.selectedCourses.find(course => course.id === row.courseId)!;
      const lessons = course.publication.snapshot.lessons;
      const saved = progress.filter(value => value.userId === row.userId && value.courseId === row.courseId);
      const completed = lessons.filter(lesson => isLessonCompleted(saved.find(item => item.lessonId === lesson.id), lesson)).length;
      const lastActiveAt = saved.map(item => item.updatedAt.toISOString()).sort().at(-1) ?? null;
      return { id: row._id, courseId: row.courseId, courseTitle: course.publication.snapshot.title, ...person(row.userId), enrolledAt: row.createdAt.toISOString(), source: row.source, completed, totalLessons: lessons.length, percent: lessons.length ? completed === lessons.length ? 100 : Math.min(99, Math.round(completed / lessons.length * 100)) : 0, lastActiveAt };
    });
  } else if (query.view === "sales") {
    result.total = await db.collection<AuthorSale>("sw_sales").countDocuments(saleFilter);
    const rows = (await db.collection<AuthorSale>("sw_sales").find(saleFilter).sort({ purchasedAt: -1, _id: -1 }).skip(skip).limit(pageSize).toArray()).map(row => authorSaleSchema.parse(row));
    const [person, splits] = await Promise.all([
      people(db, rows.map(row => row.userId)),
      readSaleSplitsByIds(db, rows.map(row => row._id)),
    ]);
    result.sales = rows.map(row => saleDto(row, person(row.userId), splits.get(row._id) ?? emptySplit));
  } else if (query.view === "evaluations") {
    const filter: Filter<CourseEvaluation> = { creatorId, courseId: { $in: ids }, ...(range ? { createdAt: range } : {}) };
    const [total, documents, evaluationSummary] = await Promise.all([
      db.collection<CourseEvaluation>("sw_course_evaluations").countDocuments(filter),
      db.collection<CourseEvaluation>("sw_course_evaluations").find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(pageSize).toArray(),
      readEvaluationSummary(db, filter, result.courses),
    ]);
    result.total = total; result.evaluationSummary = evaluationSummary;
    const rows = documents.map(row => courseEvaluationSchema.parse(row));
    const person = await people(db, rows.map(row => row.userId));
    result.evaluations = rows.map(row => ({ id: row._id, name: person(row.userId).name, courseTitle: owned.selectedCourses.find(course => course.id === row.courseId)!.publication.snapshot.title, form: row.form, publicationVersion: row.publicationVersion, version: row.version, answers: row.answers, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() }));
  } else {
    const filter = { ...feedbackFilter, ...(query.status ? { status: query.status } : {}) };
    result.total = await db.collection<CourseFeedback>("sw_course_feedback").countDocuments(filter);
    const rows = (await db.collection<CourseFeedback>("sw_course_feedback").find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(pageSize).toArray()).map(row => courseFeedbackSchema.parse(row));
    const person = await people(db, rows.map(row => row.userId));
    result.feedback = rows.map(row => {
      const course = owned.selectedCourses.find(course => course.id === row.courseId)!;
      return { ...feedbackDto(row), ...person(row.userId), courseTitle: course.publication.snapshot.title, lessonTitle: row.lessonId ? course.publication.snapshot.lessons.find(lesson => lesson.id === row.lessonId)?.title ?? "Entfernte Lektion" : null };
    });
  }
  return result;
}
export async function exportAuthorSales(db: Db, actor: Actor, query: AuthorReportQuery): Promise<string> {
  const { creatorId, ids, range } = await scope(db, actor, query);
  const records = await db.collection<AuthorSale>("sw_sales").find({ creatorId, courseId: { $in: ids }, currency: "EUR", ...(range ? { purchasedAt: range } : {}) }).sort({ purchasedAt: -1, _id: -1 }).limit(10001).toArray();
  if (records.length > 10000) throw new AuthorDataError(413);
  const rows = records.map(row => authorSaleSchema.parse(row));
  const [person, splits] = await Promise.all([
    people(db, rows.map(row => row.userId)),
    readSaleSplitsByIds(db, rows.map(row => row._id)),
  ]);
  const euro = (value: number | null) => value === null ? null : (value / 100).toFixed(2).replace(".", ",");
  return csvDocument([
    ["Bestellung", "Gekauft am (UTC)", "Kurs", "Käufer", "E-Mail", "Währung", "Betrag", "Erstattet", "Steuer", "Netto (Basis)", "Autor-Anteil", "Affiliate-Anteil", "Plattform-Anteil", "Affiliate-Verkauf", "Gebühren", "Auszahlungsbetrag", "Zahlungsstatus", "Auszahlungsstatus", "Rechnungsnummer", "Abrechnung", "Ausgezahlt am (UTC)"],
    ...rows.map(row => {
      const split = splits.get(row._id) ?? emptySplit;
      return [row.reference, row.purchasedAt.toISOString(), row.courseTitle, person(row.userId).name, person(row.userId).email, row.currency, euro(row.amountCents), euro(row.refundedCents), euro(split.retainedTaxCents), euro(split.netCents), euro(split.authorShareCents), euro(split.affiliateShareCents), euro(split.platformShareCents), split.hasAffiliate ? "Ja" : "Nein", euro(row.feeCents), euro(row.payoutCents), row.paymentStatus, row.payoutStatus, row.invoiceNumber, row.settlementReference, row.paidOutAt?.toISOString() ?? null];
    }),
  ]);
}
