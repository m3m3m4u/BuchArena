import { z } from "zod";
export const certificateSchema = z.object({ _id: z.uuid(), userId: z.uuid(), courseId: z.uuid(), publicationVersion: z.number().int().positive(), token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/), courseSlug: z.string(), courseTitle: z.string(), creatorName: z.string(), participantName: z.string(), lessonCount: z.number().int().positive(), allQuestionsVerified: z.boolean().optional(), questionCount: z.number().int().nonnegative(), issuedAt: z.date(), active: z.boolean().default(true), revokedAt: z.date().optional() });
export type Certificate = z.infer<typeof certificateSchema>;
export type CertificateSummary = { id: string; token: string; courseTitle: string; issuedAt: string; revoked: boolean };
