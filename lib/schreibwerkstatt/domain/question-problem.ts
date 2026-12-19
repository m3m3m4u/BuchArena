import { z } from "zod";

export const questionProblemSchema = z.object({
  kind: z.enum(["technical", "content"]),
  reason: z.string().trim().min(10).max(2000),
});

export type QuestionProblem = z.infer<typeof questionProblemSchema>;
