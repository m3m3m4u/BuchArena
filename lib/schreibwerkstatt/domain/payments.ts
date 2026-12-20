import { z } from "zod";

export class PaymentError extends Error {
  status: number;
  constructor(status: number) { super("PAYMENT_REQUEST_FAILED"); this.status = status; }
}

export const checkoutInputSchema = z.object({
  kind: z.enum(["course", "offer"]), productId: z.uuid(), requestId: z.uuid(),
  voucherCode: z.string().trim().min(1).max(80).optional(),
}).strict();
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;
export type PaymentState = "pending" | "paid" | "refunded" | "failed" | "expired";
export type PaymentOrderStatus = { id: string; title: string; amountCents: number; refundedCents: number; state: PaymentState; courses: { title: string; slug: string }[] };

export function stripeKeyMatchesMode(env: Record<string, string | undefined>): boolean {
  const keyMode = /^(?:sk|rk)_(test|live)_.+$/.exec(env.STRIPE_SECRET_KEY ?? "")?.[1];
  return keyMode !== undefined && keyMode === (env.STRIPE_MODE ?? "test");
}

export function invoiceTaxConfigured(taxCode: string | undefined, exemptionNote: string | undefined, live: boolean) {
  const taxable = Boolean(taxCode?.trim());
  const exempt = Boolean(exemptionNote?.trim());
  return taxable !== exempt || (!live && !taxable && !exempt);
}

export function paymentsAvailable(env: Record<string, string | undefined>): boolean {
  return env.STRIPE_PAYMENTS_ENABLED === "true" && stripeKeyMatchesMode(env) && /^whsec_/.test(env.STRIPE_WEBHOOK_SECRET ?? "")
    && invoiceTaxConfigured(env.STRIPE_COURSE_TAX_CODE, env.INVOICE_TAX_EXEMPTION_NOTE, env.STRIPE_MODE === "live");
}

/** Largest-remainder allocation preserves the exact checkout total in cents. */
export function allocateCents(total: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0 || !weights.length || weights.some(value => !Number.isSafeInteger(value) || value < 0)) throw new PaymentError(400);
  const sum = weights.reduce((a, b) => a + b, 0);
  const effective = sum ? weights : weights.map(() => 1);
  const denominator = sum || weights.length;
  const amounts = effective.map(value => Math.floor(total * value / denominator));
  let remaining = total - amounts.reduce((a, b) => a + b, 0);
  const rank = effective.map((value, index) => ({ index, remainder: total * value % denominator })).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of rank) { if (remaining === 0) break; amounts[index]++; remaining--; }
  return amounts;
}

/** Apply refunds in snapshot order. Unlike re-apportioning each new refund,
 * this is monotonic per course, including concurrent/out-of-order events. */
export function allocateRefund(total: number, amounts: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0 || amounts.some(value => !Number.isSafeInteger(value) || value < 0) || total > amounts.reduce((a, b) => a + b, 0)) throw new PaymentError(400);
  let remaining = total;
  return amounts.map(amount => { const refund = Math.min(amount, remaining); remaining -= refund; return refund; });
}

export function checkoutUrl(value: string | null): string {
  if (!value) throw new PaymentError(503);
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com" || url.username || url.password || url.port) throw new PaymentError(503);
  return url.href;
}
