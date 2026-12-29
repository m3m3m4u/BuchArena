import { z } from "zod";
import {
  CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS,
  creatorPayoutFilterSchema,
  creatorPayoutPeriodSchema,
  type CreatorPayoutFilter,
  type CreatorPayoutPeriod,
  type CreatorPayoutSchedule,
} from "./creator-payouts";

export { CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS };

export const AFFILIATE_DAYS = 30;
export const AFFILIATE_RATE_BPS = 5000;
export const STANDARD_PLATFORM_RATE_BPS = 2000;
export const STANDARD_AUTHOR_RATE_BPS = 10000 - STANDARD_PLATFORM_RATE_BPS;
// Split the remaining half between author and platform at the same 80/20 rate.
export const AFFILIATE_PLATFORM_RATE_BPS = (10000 - AFFILIATE_RATE_BPS) * STANDARD_PLATFORM_RATE_BPS / 10000;
export const AFFILIATE_AUTHOR_RATE_BPS = 10000 - AFFILIATE_RATE_BPS - AFFILIATE_PLATFORM_RATE_BPS;
export const AFFILIATE_COOKIE = "bucharena_sw_referral";
export const affiliateAliasSchema = z.string().trim().toLowerCase().min(3).max(32).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const affiliateAliasSettingsSchema = z.object({ alias: affiliateAliasSchema }).strict();
export const affiliateCodeSchema = z.union([z.string().regex(/^[a-zA-Z0-9_-]{16,80}$/), affiliateAliasSchema]);
export const affiliateSettingsSchema = z.object({ active: z.boolean() }).strict();
export const referralConsentSchema = z.object({ code: affiliateCodeSchema, consent: z.literal(true) }).strict();
export const affiliatePayoutSchema = z.object({ saleId: z.uuid(), reference: z.string().trim().min(3).max(200) }).strict();

export const affiliateAdminQuerySchema = z.object({
  filter: creatorPayoutFilterSchema.default("all"),
  q: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict();

export const affiliateBatchPayoutSchema = z.object({
  affiliateId: z.uuid(),
  amountCents: z.number().int().min(1).max(100_000_000),
  periodKind: creatorPayoutPeriodSchema.default("month_end"),
  reference: z.string().trim().min(3).max(200),
  idempotencyKey: z.uuid(),
}).strict();

export type AffiliateAdminQuery = z.infer<typeof affiliateAdminQuerySchema>;
export type AffiliateBatchPayoutInput = z.infer<typeof affiliateBatchPayoutSchema>;

export class AffiliateError extends Error {
  status: 400 | 403 | 404 | 409;
  constructor(status: 400 | 403 | 404 | 409, message: string) { super(message); this.status = status; }
}

export type Affiliate = { _id: string; code: string; alias?: string; active: boolean; createdAt: Date; updatedAt: Date };
export type AffiliateAlias = { _id: string; affiliateId: string; createdAt: Date };
export type ReferralVisit = { _id: string; affiliateId: string; createdAt: Date; expiresAt: Date; userId?: string };
export type AffiliateReferral = { _id: string; affiliateId: string; createdAt: Date; expiresAt: Date };
export type AffiliatePayout = {
  _id: string;
  affiliateId: string;
  amountCents: number;
  periodKind?: CreatorPayoutPeriod;
  reference: string;
  adminId: string;
  createdAt: Date;
};
export type AffiliatePayoutEntry = {
  id: string;
  amountCents: number;
  periodKind: CreatorPayoutPeriod;
  reference: string;
  createdAt: string;
};
export type AffiliateSaleRow = {
  id: string;
  courseTitle: string;
  purchasedAt: string;
  amountCents: number;
  taxCents: number;
  netCents: number;
  commissionCents: number;
  authorShareCents: number;
  platformShareCents: number;
  paidCents: number;
  balanceCents: number;
  rateBps: number;
  reference: string | null;
};
export type AffiliateReport = {
  affiliate: { code: string; alias?: string; active: boolean } | null;
  registrations: number;
  commissionCents: number;
  paidCents: number;
  balanceCents: number;
  schedule: CreatorPayoutSchedule;
  payouts: AffiliatePayoutEntry[];
  sales: AffiliateSaleRow[];
  total: number;
  page: number;
};

export type AdminAffiliatePayoutRow = {
  affiliateId: string;
  affiliateName: string;
  affiliateEmail: string | null;
  active: boolean;
  registrations: number;
  salesCount: number;
  grossCents: number;
  taxCents: number;
  refundedCents: number;
  retainedCents: number;
  commissionCents: number;
  authorShareCents: number;
  platformShareCents: number;
  paidCents: number;
  balanceCents: number;
  lastSaleAt: string | null;
  lastPayoutAt: string | null;
  schedule: CreatorPayoutSchedule;
};

export type AdminAffiliatePayoutHistoryRow = AffiliatePayoutEntry & {
  affiliateId: string;
  affiliateName: string;
  adminName: string;
};

export type AdminAffiliatePayoutsSummary = {
  totalAffiliates: number;
  dueAffiliatesCount: number;
  dueTotalCents: number;
  openTotalCents: number;
  belowThresholdTotalCents: number;
  negativeTotalCents: number;
  earnedTotalCents: number;
  paidOutTotalCents: number;
  authorShareTotalCents: number;
  platformShareTotalCents: number;
};

export type AdminAffiliatePayoutsReport = {
  filter: CreatorPayoutFilter;
  page: number;
  pageSize: number;
  total: number;
  summary: AdminAffiliatePayoutsSummary;
  affiliates: AdminAffiliatePayoutRow[];
  recentPayouts: AdminAffiliatePayoutHistoryRow[];
  sales: (AffiliateSaleRow & { affiliateName: string })[];
  salesTotal: number;
};

export function retainedNetCents(amountCents: number, refundedCents = 0, taxCents = 0): number {
  if (![amountCents, refundedCents, taxCents].every(Number.isSafeInteger) || amountCents < 0 || amountCents > 10_000_000 || refundedCents < 0 || refundedCents > amountCents || taxCents < 0 || taxCents > amountCents) {
    throw new AffiliateError(400, "Ungültige Provisionsbeträge.");
  }
  const retainedGrossCents = amountCents - refundedCents;
  if (amountCents === 0 || retainedGrossCents === 0) return 0;
  if (refundedCents === 0) return amountCents - taxCents;
  return Math.floor((2 * (amountCents - taxCents) * retainedGrossCents + amountCents) / (2 * amountCents));
}
export function affiliateCommission(amountCents: number, refundedCents: number, rateBps: number, taxCents = 0) {
  if (!Number.isSafeInteger(rateBps) || rateBps < 0 || rateBps > 10000) throw new AffiliateError(400, "Ungültige Provisionsbeträge.");
  const netCents = retainedNetCents(amountCents, refundedCents, taxCents);
  return Math.floor((netCents * rateBps + 5000) / 10000);
}
/** Deduct tax (and proportional refunds) first, then affiliate (50% of net),
 * then split the remainder 80/20 (author/platform). Author receives the rounding
 * remainder so tax + affiliate + author + platform always equals retained gross. */
export function saleRevenueSplit(amountCents: number, refundedCents = 0, affiliateRateBps = 0, taxCents = 0) {
  const netCents = retainedNetCents(amountCents, refundedCents, taxCents);
  const retainedGrossCents = amountCents - refundedCents;
  const retainedTaxCents = retainedGrossCents - netCents;
  const affiliateCents = affiliateCommission(amountCents, refundedCents, affiliateRateBps, taxCents);
  const platformCents = Math.floor(((netCents - affiliateCents) * STANDARD_PLATFORM_RATE_BPS + 5000) / 10000);
  const authorCents = netCents - affiliateCents - platformCents;
  return { retainedCents: netCents, retainedGrossCents, taxCents: retainedTaxCents, affiliateCents, authorCents, platformCents };
}
export type AffiliateAttributionCandidate = {
  affiliateId: string;
  createdAt: Date;
  expiresAt: Date;
};

/** Selects the latest valid (Last-Touch) attribution candidate, ignoring expired entries and self-referrals. */
export function pickLatestAffiliateCandidate(
  candidates: readonly (AffiliateAttributionCandidate | null | undefined)[],
  buyerUserId: string,
  now = new Date(),
): AffiliateAttributionCandidate | null {
  const nowMs = now.getTime();
  let winner: AffiliateAttributionCandidate | null = null;
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (candidate.affiliateId === buyerUserId) continue;
    if (candidate.expiresAt.getTime() <= nowMs) continue;
    if (!winner || candidate.createdAt.getTime() >= winner.createdAt.getTime()) {
      winner = candidate;
    }
  }
  return winner;
}

export function referralToken(headers: Headers) {
  const value = (headers.get("cookie") ?? "").split(";").map(value => value.trim()).find(value => value.startsWith(`${AFFILIATE_COOKIE}=`))?.slice(AFFILIATE_COOKIE.length + 1);
  return value && /^[a-zA-Z0-9_-]{43}$/.test(value) ? value : null;
}
