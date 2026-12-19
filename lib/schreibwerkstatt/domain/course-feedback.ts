import { z } from "zod";
import { questionProblemSchema } from "./question-problem";

export const feedbackCategories = ["general", "question", "issue", "praise"] as const;
export const feedbackStatuses = ["new", "read", "resolved"] as const;
export const feedbackInputSchema = z.object({
  version: z.number().int().nonnegative(), lessonId: z.uuid().nullable().default(null),
  category: z.enum(feedbackCategories), rating: z.number().int().min(1).max(5).nullable(),
  message: z.string().trim().min(3).max(4000),
}).strict();
export const feedbackReplySchema = z.object({
  version: z.number().int().positive(), status: z.enum(feedbackStatuses), reply: z.string().trim().max(4000),
}).strict();
export const courseFeedbackSchema = feedbackInputSchema.omit({ version: true }).extend({
  questionReports: z.record(z.string(), questionProblemSchema.extend({ questionId: z.uuid(), prompt: z.string(), publicationVersion: z.number().int().positive() })).optional(),
  _id: z.uuid(), courseId: z.uuid(), creatorId: z.uuid(), userId: z.uuid(),
  status: z.enum(feedbackStatuses), version: z.number().int().positive(),
  reply: z.object({ message: z.string().max(4000), updatedAt: z.date() }).nullable(),
  createdAt: z.date(), updatedAt: z.date(),
});
export type CourseFeedback = z.infer<typeof courseFeedbackSchema>;
export type FeedbackInput = z.infer<typeof feedbackInputSchema>;
export type FeedbackReply = z.infer<typeof feedbackReplySchema>;
export type FeedbackDto = Omit<CourseFeedback, "_id" | "creatorId" | "userId" | "createdAt" | "updatedAt" | "reply"> & { id: string; createdAt: string; updatedAt: string; reply: { message: string; updatedAt: string } | null };
export type AuthorFeedbackRow = FeedbackDto & { name: string; email: string | null; courseTitle: string; lessonTitle: string | null };
export const feedbackCategoryLabels = { general: "Rückmeldung", question: "Frage", issue: "Problem melden", praise: "Lob" } as const;
export const feedbackStatusLabels = { new: "Neu", read: "Gelesen", resolved: "Erledigt" } as const;
