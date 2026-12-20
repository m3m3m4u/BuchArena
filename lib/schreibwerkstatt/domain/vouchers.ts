import { z } from "zod";

export class VoucherError extends Error {
  status: 400 | 403 | 404 | 409 | 429;
  constructor(status: 400 | 403 | 404 | 409 | 429, message: string) {
    super(message);
    this.status = status;
  }
}

export const VOUCHER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeVoucherCode(value: string): string {
  return value.trim().toUpperCase();
}

export const voucherCodeSchema = z
  .string()
  .transform(normalizeVoucherCode)
  .pipe(
    z
      .string()
      .min(4, "Der Code muss mindestens 4 Zeichen lang sein.")
      .max(40, "Der Code darf höchstens 40 Zeichen lang sein.")
      .regex(
        /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$/,
        "Verwende 4–40 Buchstaben (A–Z), Zahlen sowie Bindestrich oder Unterstrich zwischen Zeichen.",
      ),
  );

export function generateRandomVoucherCode(
  randomBytesFn?: (size: number) => Uint8Array,
): string {
  const bytes = randomBytesFn
    ? randomBytesFn(10)
    : globalThis.crypto.getRandomValues(new Uint8Array(10));
  let chars = "";
  for (let i = 0; i < 10; i++) {
    chars += VOUCHER_ALPHABET[bytes[i] % VOUCHER_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 10)}`;
}

const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Bitte ein gültiges Datum (JJJJ-MM-TT) wählen.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      value >= "2020-01-01" &&
      value <= "2100-12-31" &&
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "Bitte ein gültiges Datum wählen.");

/**
 * Computes the instant corresponding to 23:59:59.999 Europe/Vienna on the given YYYY-MM-DD day.
 */
export function viennaEndOfDay(day: string): Date {
  const nextDay = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const midnight = Date.parse(`${nextDay}T00:00:00Z`);
  let result = midnight;
  for (let iteration = 0; iteration < 3; iteration++) {
    const zone =
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Vienna",
        timeZoneName: "longOffset",
      })
        .formatToParts(result)
        .find((part) => part.type === "timeZoneName")?.value ?? "GMT";
    const match = zone.match(/GMT([+-])(\d{2}):(\d{2})/);
    const offset = match
      ? (Number(match[2]) * 60 + Number(match[3])) * (match[1] === "+" ? 1 : -1)
      : 0;
    result = midnight - offset * 60_000;
  }
  return new Date(result - 1);
}

export const voucherKindSchema = z.enum(["free", "percent", "amount"]);
export type VoucherKind = z.infer<typeof voucherKindSchema>;

export const voucherSchema = z.object({
  _id: z.uuid(),
  creatorId: z.uuid(),
  code: z.string(),
  kind: voucherKindSchema,
  percentOff: z.number().int().min(1).max(100).nullable(),
  amountOffCents: z.number().int().min(50).max(10_000_000).nullable(),
  courseIds: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, "duplicate_courses"),
  maxRedemptions: z.number().int().min(1).max(100_000).nullable(),
  redeemedCount: z.number().int().nonnegative(),
  expiresOn: daySchema.nullable(),
  expiresAt: z.date().nullable(),
  note: z.string().max(200).default(""),
  active: z.boolean(),
  version: z.number().int().positive(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type Voucher = z.infer<typeof voucherSchema>;

export const voucherRedemptionSchema = z.object({
  _id: z.uuid(),
  voucherId: z.uuid(),
  creatorId: z.uuid(),
  userId: z.uuid(),
  courseId: z.uuid(),
  code: z.string(),
  source: z.enum(["free", "purchase"]),
  orderId: z.uuid().optional(),
  originalCents: z.number().int().nonnegative(),
  discountCents: z.number().int().nonnegative(),
  finalCents: z.number().int().nonnegative(),
  createdAt: z.date(),
});
export type VoucherRedemption = z.infer<typeof voucherRedemptionSchema>;

export const voucherCreateInputSchema = z
  .object({
    code: z.union([z.literal(""), voucherCodeSchema]).optional(),
    kind: voucherKindSchema,
    percentOff: z.number().int().min(1).max(100).nullable().optional(),
    amountOffCents: z.number().int().min(50).max(10_000_000).nullable().optional(),
    courseIds: z
      .array(z.uuid())
      .min(1, "Bitte mindestens einen Kurs auswählen.")
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate_courses"),
    maxRedemptions: z.number().int().min(1).max(100_000).nullable().optional(),
    expiresOn: z.union([z.literal(""), daySchema]).nullable().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.kind === "percent" && (input.percentOff === null || input.percentOff === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["percentOff"],
        message: "Bitte einen Prozentsatz zwischen 1 und 100 angeben.",
      });
    }
    if (input.kind === "amount" && (input.amountOffCents === null || input.amountOffCents === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["amountOffCents"],
        message: "Bitte einen Rabattbetrag ab 0,50 € angeben.",
      });
    }
  });
export type VoucherCreateInput = z.infer<typeof voucherCreateInputSchema>;

export const voucherUpdateInputSchema = z
  .object({
    version: z.number().int().positive(),
    active: z.boolean().optional(),
    courseIds: z
      .array(z.uuid())
      .min(1, "Bitte mindestens einen Kurs auswählen.")
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate_courses")
      .optional(),
    maxRedemptions: z.number().int().min(1).max(100_000).nullable().optional(),
    expiresOn: z.union([z.literal(""), daySchema]).nullable().optional(),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
export type VoucherUpdateInput = z.infer<typeof voucherUpdateInputSchema>;

export const voucherPreviewInputSchema = z
  .object({
    courseId: z.uuid(),
    code: z.string().trim().min(1).max(80),
  })
  .strict();

export const voucherRedeemInputSchema = z
  .object({
    courseId: z.uuid(),
    code: z.string().trim().min(1).max(80),
  })
  .strict();

export type VoucherPricingResult =
  | {
      ok: true;
      originalCents: number;
      discountCents: number;
      finalCents: number;
      isFree: boolean;
    }
  | {
      ok: false;
      reason: "free_course" | "below_stripe_minimum";
      finalCents?: number;
    };

export function calculateVoucherPricing(
  voucher: Pick<Voucher, "kind" | "percentOff" | "amountOffCents">,
  originalCents: number,
): VoucherPricingResult {
  if (!Number.isSafeInteger(originalCents) || originalCents <= 0) {
    return { ok: false, reason: "free_course" };
  }
  let discountCents = 0;
  if (voucher.kind === "free") {
    discountCents = originalCents;
  } else if (voucher.kind === "percent") {
    const percent = voucher.percentOff ?? 0;
    discountCents =
      percent >= 100
        ? originalCents
        : Math.min(originalCents, Math.round((originalCents * percent) / 100));
  } else {
    discountCents = Math.min(originalCents, voucher.amountOffCents ?? 0);
  }
  const finalCents = originalCents - discountCents;
  if (finalCents > 0 && finalCents < 50) {
    return { ok: false, reason: "below_stripe_minimum", finalCents };
  }
  return {
    ok: true,
    originalCents,
    discountCents,
    finalCents,
    isFree: finalCents === 0,
  };
}

export function checkVoucherEligibility(
  voucher: Pick<Voucher, "active" | "courseIds" | "expiresAt" | "maxRedemptions" | "redeemedCount">,
  courseId: string,
  now = new Date(),
): { ok: true } | { ok: false; message: string } {
  if (!voucher.courseIds.includes(courseId)) {
    return { ok: false, message: "Dieser Gutscheincode gilt nicht für diesen Kurs." };
  }
  if (!voucher.active) {
    return { ok: false, message: "Dieser Gutscheincode ist derzeit deaktiviert." };
  }
  if (voucher.expiresAt && voucher.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, message: "Dieser Gutscheincode ist bereits abgelaufen." };
  }
  if (voucher.maxRedemptions !== null && voucher.redeemedCount >= voucher.maxRedemptions) {
    return { ok: false, message: "Dieser Gutscheincode wurde bereits vollständig eingelöst." };
  }
  return { ok: true };
}

export type VoucherCourseOption = {
  id: string;
  title: string;
  slug: string | null;
  priceCents: number;
  published: boolean;
};

export type VoucherDto = {
  id: string;
  code: string;
  kind: VoucherKind;
  percentOff: number | null;
  amountOffCents: number | null;
  courseIds: string[];
  maxRedemptions: number | null;
  redeemedCount: number;
  expiresOn: string | null;
  note: string;
  active: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type VoucherPreviewDto = {
  code: string;
  kind: VoucherKind;
  percentOff: number | null;
  amountOffCents: number | null;
  originalCents: number;
  discountCents: number;
  finalCents: number;
  isFree: boolean;
};
