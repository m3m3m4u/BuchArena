import { z } from "zod";
import { authorReportQuerySchema } from "./author-report";
import type { Role } from "./schemas";

export class AdminError extends Error {
  status: 400 | 401 | 403 | 404 | 409;
  constructor(status: 400 | 401 | 403 | 404 | 409) { super("ADMIN_REQUEST_FAILED"); this.status = status; }
}
export const adminQuerySchema = z.object({
  from: authorReportQuerySchema.shape.from, to: authorReportQuerySchema.shape.to, page: authorReportQuerySchema.shape.page,
  view: z.enum(["users", "courses", "sales"]).default("users"), q: z.string().trim().max(200).default(""),
  courseStatus: z.enum(["all", "published", "draft", "archived", "disabled"]).default("all"),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to);
export type AdminQuery = z.infer<typeof adminQuerySchema>;
export const moderationInputSchema = z.object({ disabled: z.boolean(), version: z.number().int().nonnegative(), reason: z.string().trim().min(3).max(500) }).strict();
export const creatorAccessInputSchema = z.object({ creator: z.boolean(), version: z.number().int().nonnegative(), reason: z.string().trim().min(3).max(500) }).strict();
export const impersonationInputSchema = z.object({ userId: z.uuid(), reason: z.string().trim().min(3).max(500) }).strict();
export type ModerationInput = z.infer<typeof moderationInputSchema>;
export type CreatorAccessInput = z.infer<typeof creatorAccessInputSchema>;
export type AdminUserRow = { id: string; name: string; email: string; roles: Role[]; disabled: boolean; version: number; createdAt: string };
export type AdminCourseRow = { id: string; source: "workshop" | "normalized"; title: string; ownerName: string; ownerEmail: string | null; status: string; disabled: boolean; deleted?: boolean; updatedAt?: string; version: number; slug: string | null };
export type AdminSaleRow = { id: string; reference: string; courseTitle: string; buyerEmail: string | null; creatorName: string; purchasedAt: string; amountCents: number; refundedCents: number; feeCents: number | null; payoutCents: number | null; paymentStatus: string; payoutStatus: string };
export type AdminReport = {
  view: AdminQuery["view"]; page: number; pageSize: number; total: number;
  users: AdminUserRow[]; courses: AdminCourseRow[]; sales: AdminSaleRow[];
  summary: { users: number; courses: number; paidSales: number; grossCents: number; refundedCents: number; feeCents: number | null; pendingPayoutCents: number | null; paidOutCents: number | null };
};
export const IMPERSONATION_COOKIE = "bucharena_sw_admin_impersonation";
export const IMPERSONATION_SECONDS = 15 * 60;
