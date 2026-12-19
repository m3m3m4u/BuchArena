import type { Db, Filter } from "mongodb";
import { agreementOptions, type CourseEvaluation } from "../domain/course-evaluation";
import type { AuthorEvaluationSummary, EvaluationQuestionSummary } from "../domain/evaluation-summary";

type QuestionAggregate = {
  _id: { courseId: string; formId: string; questionId: string };
  formTitle: string;
  label: string;
  type: EvaluationQuestionSummary["type"];
  publicationVersions: number[];
  responseCount: number;
  answered: number;
  sum: number;
  counts: number[];
};

/** Aggregate every matching response in MongoDB, independently of the detail page. */
export async function readEvaluationSummary(db: Db, filter: Filter<CourseEvaluation>, courses: { id: string; title: string }[]): Promise<AuthorEvaluationSummary[]> {
  const rows = await db.collection<CourseEvaluation>("sw_course_evaluations").aggregate<QuestionAggregate>([
    { $match: filter },
    { $unwind: { path: "$form.questions", includeArrayIndex: "questionOrder" } },
    { $set: { answer: { $arrayElemAt: [{ $filter: { input: "$answers", as: "answer", cond: { $eq: ["$$answer.questionId", "$form.questions.id"] } } }, 0] } } },
    { $set: {
      scaleAnswered: { $and: [{ $eq: ["$form.questions.type", "scale"] }, { $in: ["$answer.value", [1, 2, 3, 4]] }] },
      textAnswered: { $and: [{ $eq: ["$form.questions.type", "text"] }, { $ne: [{ $trim: { input: { $cond: [{ $eq: [{ $type: "$answer.value" }, "string"] }, "$answer.value", ""] } } }, ""] }] },
    } },
    { $group: {
      _id: { courseId: "$courseId", formId: "$formId", questionId: "$form.questions.id" },
      formTitle: { $first: "$form.title" }, label: { $first: "$form.questions.label" }, type: { $first: "$form.questions.type" },
      questionOrder: { $min: "$questionOrder" }, publicationVersions: { $addToSet: "$publicationVersion" },
      responseCount: { $sum: 1 }, answered: { $sum: { $cond: [{ $or: ["$scaleAnswered", "$textAnswered"] }, 1, 0] } },
      sum: { $sum: { $cond: ["$scaleAnswered", "$answer.value", 0] } },
      ...Object.fromEntries(agreementOptions.map(option => [`count${option.value}`, { $sum: { $cond: [{ $and: ["$scaleAnswered", { $eq: ["$answer.value", option.value] }] }, 1, 0] } }])),
    } },
    { $sort: { "_id.courseId": 1, "_id.formId": 1, questionOrder: 1 } },
    { $set: { counts: agreementOptions.map(option => `$count${option.value}`) } },
  ]).toArray();

  const groups = new Map<string, AuthorEvaluationSummary>();
  for (const row of rows) {
    const key = JSON.stringify([row._id.courseId, row._id.formId]);
    let group = groups.get(key);
    if (!group) {
      group = {
        courseId: row._id.courseId, courseTitle: courses.find(course => course.id === row._id.courseId)?.title ?? "Kurs",
        formId: row._id.formId, formTitle: row.formTitle, publicationVersions: row.publicationVersions.sort((a, b) => a - b),
        responseCount: row.responseCount, questions: [],
      };
      groups.set(key, group);
    }
    group.questions.push({
      id: row._id.questionId, label: row.label, type: row.type, answered: row.answered, unanswered: row.responseCount - row.answered,
      average: row.type === "scale" && row.answered ? row.sum / row.answered : null,
      distribution: row.type === "scale" ? agreementOptions.map((option, index) => ({ value: option.value, count: row.counts[index] })) : [],
    });
  }
  return [...groups.values()].sort((a, b) => a.courseTitle.localeCompare(b.courseTitle, "de") || Math.max(...b.publicationVersions) - Math.max(...a.publicationVersions));
}
