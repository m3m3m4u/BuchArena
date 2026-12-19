import { z } from "zod";

export const CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS = 10_000;
export const CREATOR_PAYOUT_TIMEZONE = "Europe/Vienna";

export class CreatorPayoutError extends Error {
  status: 400 | 403 | 404 | 409;
  constructor(status: 400 | 403 | 404 | 409, message: string) {
    super(message);
    this.status = status;
  }
}

export const creatorPayoutPeriodSchema = z.enum(["month_end", "year_end", "manual"]);
export const creatorPayoutFilterSchema = z.enum(["all", "due", "open", "settled"]);
export const creatorPayoutAdminQuerySchema = z.object({
  filter: creatorPayoutFilterSchema.default("all"),
  q: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict();

export const creatorPayoutInputSchema = z.object({
  creatorId: z.uuid(),
  amountCents: z.number().int().min(1).max(100_000_000),
  periodKind: creatorPayoutPeriodSchema.default("month_end"),
  reference: z.string().trim().min(3).max(200),
  idempotencyKey: z.uuid(),
}).strict();

export type CreatorPayoutPeriod = z.infer<typeof creatorPayoutPeriodSchema>;
export type CreatorPayoutFilter = z.infer<typeof creatorPayoutFilterSchema>;
export type CreatorPayoutAdminQuery = z.infer<typeof creatorPayoutAdminQuerySchema>;
export type CreatorPayoutInput = z.infer<typeof creatorPayoutInputSchema>;

export type CreatorPayoutDueStatus =
  | "month_end_due"
  | "year_end_due"
  | "below_threshold"
  | "settled"
  | "negative_balance";

export type CreatorPayoutSchedule = {
  status: CreatorPayoutDueStatus;
  dueNow: boolean;
  thresholdCents: number;
  remainingToThresholdCents: number;
  nextPayoutDate: string | null;
  priorYearUnpaidCents: number;
};

export type CreatorPayoutRecord = {
  _id: string;
  creatorId: string;
  amountCents: number;
  periodKind: CreatorPayoutPeriod;
  reference: string;
  adminId: string;
  createdAt: Date;
};

export type CreatorPayoutEntry = {
  id: string;
  amountCents: number;
  periodKind: CreatorPayoutPeriod;
  reference: string;
  createdAt: string;
};

export type CreatorPayoutOverview = {
  earnedCents: number;
  paidOutCents: number;
  balanceCents: number;
  paidSalesCount: number;
  affiliateSalesCount: number;
  schedule: CreatorPayoutSchedule;
  payouts: CreatorPayoutEntry[];
};

export type AdminCreatorPayoutRow = {
  creatorId: string;
  creatorName: string;
  creatorEmail: string | null;
  creatorSlug: string | null;
  paidSalesCount: number;
  affiliateSalesCount: number;
  grossCents: number;
  taxCents: number;
  refundedCents: number;
  retainedCents: number;
  authorShareCents: number;
  affiliateShareCents: number;
  platformShareCents: number;
  paidOutCents: number;
  balanceCents: number;
  lastSaleAt: string | null;
  lastPayoutAt: string | null;
  schedule: CreatorPayoutSchedule;
};

export type AdminCreatorPayoutHistoryRow = CreatorPayoutEntry & {
  creatorId: string;
  creatorName: string;
  adminName: string;
};

export type AdminCreatorPayoutsSummary = {
  totalCreators: number;
  dueCreatorsCount: number;
  dueTotalCents: number;
  openTotalCents: number;
  belowThresholdTotalCents: number;
  negativeTotalCents: number;
  earnedTotalCents: number;
  paidOutTotalCents: number;
  platformShareTotalCents: number;
  affiliateShareTotalCents: number;
};

export type AdminCreatorPayoutsReport = {
  filter: CreatorPayoutFilter;
  page: number;
  pageSize: number;
  total: number;
  summary: AdminCreatorPayoutsSummary;
  creators: AdminCreatorPayoutRow[];
  recentPayouts: AdminCreatorPayoutHistoryRow[];
};

export function viennaDateParts(date: Date): { year: number; month: number; day: number } {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: CREATOR_PAYOUT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [year, month, day] = formatted.split("-").map(Number);
  return { year, month, day };
}

export function viennaMonthEndIso(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

export function viennaYearStart(year: number): Date {
  const midnight = Date.parse(`${String(year).padStart(4, "0")}-01-01T00:00:00Z`);
  let result = midnight;
  for (let iteration = 0; iteration < 3; iteration++) {
    const zone = new Intl.DateTimeFormat("en-GB", {
      timeZone: CREATOR_PAYOUT_TIMEZONE,
      timeZoneName: "longOffset",
    }).formatToParts(result).find(part => part.type === "timeZoneName")?.value ?? "GMT";
    const match = zone.match(/GMT([+-])(\d{2}):(\d{2})/);
    const offset = match ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1) : 0;
    result = midnight - offset * 60_000;
  }
  return new Date(result);
}

export function evaluateCreatorPayoutSchedule({
  balanceCents,
  priorYearUnpaidCents,
  now = new Date(),
}: {
  balanceCents: number;
  priorYearUnpaidCents: number;
  now?: Date;
}): CreatorPayoutSchedule {
  const thresholdCents = CREATOR_MONTHLY_PAYOUT_THRESHOLD_CENTS;
  if (balanceCents < 0) {
    return {
      status: "negative_balance",
      dueNow: false,
      thresholdCents,
      remainingToThresholdCents: 0,
      nextPayoutDate: null,
      priorYearUnpaidCents: 0,
    };
  }
  if (balanceCents === 0) {
    return {
      status: "settled",
      dueNow: false,
      thresholdCents,
      remainingToThresholdCents: 0,
      nextPayoutDate: null,
      priorYearUnpaidCents: 0,
    };
  }
  const { year, month } = viennaDateParts(now);
  const overduePriorYear = Math.max(0, Math.min(balanceCents, priorYearUnpaidCents));
  if (balanceCents >= thresholdCents) {
    return {
      status: "month_end_due",
      dueNow: true,
      thresholdCents,
      remainingToThresholdCents: 0,
      nextPayoutDate: viennaMonthEndIso(year, month),
      priorYearUnpaidCents: overduePriorYear,
    };
  }
  if (overduePriorYear > 0) {
    return {
      status: "year_end_due",
      dueNow: true,
      thresholdCents,
      remainingToThresholdCents: 0,
      nextPayoutDate: `${String(year - 1).padStart(4, "0")}-12-31`,
      priorYearUnpaidCents: overduePriorYear,
    };
  }
  if (month === 12) {
    return {
      status: "year_end_due",
      dueNow: true,
      thresholdCents,
      remainingToThresholdCents: 0,
      nextPayoutDate: `${String(year).padStart(4, "0")}-12-31`,
      priorYearUnpaidCents: 0,
    };
  }
  return {
    status: "below_threshold",
    dueNow: false,
    thresholdCents,
    remainingToThresholdCents: thresholdCents - balanceCents,
    nextPayoutDate: `${String(year).padStart(4, "0")}-12-31`,
    priorYearUnpaidCents: 0,
  };
}
