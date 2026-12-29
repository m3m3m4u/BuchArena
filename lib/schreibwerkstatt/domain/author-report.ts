import { z } from "zod";

export class AuthorDataError extends Error {
  status: 400 | 403 | 404 | 409 | 413;
  constructor(status: 400 | 403 | 404 | 409 | 413) { super("AUTHOR_DATA_REQUEST_FAILED"); this.status = status; }
}
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00Z`);
  return value >= "1900-01-01" && value <= "9998-12-31" && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
export const authorReportQuerySchema = z.object({
  view: z.enum(["participants", "sales", "feedback", "evaluations"]).default("participants"),
  courseId: z.uuid().optional(), from: day.optional(), to: day.optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(["new", "read", "resolved"]).optional(),
  format: z.literal("csv").optional(),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to);
export type AuthorReportQuery = z.infer<typeof authorReportQuerySchema>;

/** Immutable checkout amounts per course, including bundle allocations. Never
 * derive historical sales or fees from today's course price or commission.
 * This ledger is written only by a trusted payment integration, not a public API.
 */
export const authorSaleSchema = z.object({
  _id: z.uuid(), creatorId: z.uuid(), courseId: z.uuid(), userId: z.uuid(),
  affiliateId: z.uuid().nullable().optional(),
  reference: z.string().min(1).max(200), purchasedAt: z.date(), currency: z.literal("EUR"),
  courseTitle: z.string().min(1).max(200), amountCents: z.number().int().min(0).max(10_000_000),
  taxCents: z.number().int().min(0).default(0),
  refundedCents: z.number().int().min(0).default(0),
  feeCents: z.number().int().nonnegative().nullable().default(null),
  payoutCents: z.number().int().nonnegative().nullable().default(null),
  paymentStatus: z.enum(["pending", "paid", "refunded", "cancelled"]),
  payoutStatus: z.enum(["pending", "paid", "not_applicable"]),
  invoiceNumber: z.string().max(200).nullable().default(null),
  settlementReference: z.string().max(200).nullable().default(null),
  paidOutAt: z.date().nullable().default(null),
}).strict().refine(value => value.taxCents <= value.amountCents && value.refundedCents <= value.amountCents && (value.paymentStatus !== "refunded" || value.refundedCents === value.amountCents));
export type AuthorSale = z.infer<typeof authorSaleSchema>;

function viennaMidnight(day: string): Date {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  let result = midnight;
  for (let iteration = 0; iteration < 3; iteration++) {
    const zone = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", timeZoneName: "longOffset" }).formatToParts(result).find(part => part.type === "timeZoneName")?.value ?? "GMT";
    const match = zone.match(/GMT([+-])(\d{2}):(\d{2})/);
    const offset = match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1) : 0;
    result = midnight - offset * 60_000;
  }
  return new Date(result);
}
export function reportDateRange(query: Pick<AuthorReportQuery, "from" | "to">): { $gte?: Date; $lt?: Date } | undefined {
  if (!query.from && !query.to) return undefined;
  const next = query.to ? new Date(Date.parse(`${query.to}T00:00:00Z`) + 86400000).toISOString().slice(0, 10) : null;
  return { ...(query.from ? { $gte: viennaMidnight(query.from) } : {}), ...(next ? { $lt: viennaMidnight(next) } : {}) };
}
export function csvDocument(rows: readonly (readonly (string | number | null)[])[]): string {
  const cell = (value: string | number | null) => {
    let text = value === null ? "" : String(value);
    if (typeof value === "string" && /^[\s]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return "\uFEFF" + rows.map(row => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
export type AuthorCourse = { id: string; title: string; slug: string; archived: boolean; totalLessons: number };
export type ParticipantRow = { id: string; courseId: string; courseTitle: string; name: string; email: string | null; enrolledAt: string; source: "free" | "purchase" | "assignment" | "voucher"; completed: number; totalLessons: number; percent: number; lastActiveAt: string | null };
export type SaleRow = Omit<AuthorSale, "_id" | "creatorId" | "userId" | "purchasedAt" | "paidOutAt"> & { id: string; name: string; email: string | null; purchasedAt: string; paidOutAt: string | null; netCents: number; retainedTaxCents: number; authorShareCents: number; affiliateShareCents: number; platformShareCents: number; hasAffiliate: boolean };
export type AuthorSummary = { enrollments: number; paidSales: number; grossCents: number; refundedCents: number; authorShareCents: number; feeCents: number | null; pendingPayoutCents: number | null; paidOutCents: number | null; newFeedback: number; missingPaymentData: number };
