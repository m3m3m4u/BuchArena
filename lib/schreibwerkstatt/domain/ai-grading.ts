import { z } from "zod";

export const aiAssessmentSchema = z.object({
  verdict: z.enum(["correct", "incorrect", "uncertain"]),
  feedback: z.string().trim().min(1).max(2000),
  strengths: z.array(z.string().trim().min(1).max(400)).max(5).default([]),
  improvements: z.array(z.string().trim().min(1).max(400)).max(5).default([]),
});

export type AiAssessment = z.infer<typeof aiAssessmentSchema>;
