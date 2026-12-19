import type { EvaluationForm } from "./course-evaluation";

export type EvaluationQuestionSummary = {
  id: string;
  label: string;
  type: EvaluationForm["questions"][number]["type"];
  answered: number;
  unanswered: number;
  average: number | null;
  distribution: { value: number; count: number }[];
};

export type AuthorEvaluationSummary = {
  courseId: string;
  courseTitle: string;
  formId: string;
  formTitle: string;
  publicationVersions: number[];
  responseCount: number;
  questions: EvaluationQuestionSummary[];
};
