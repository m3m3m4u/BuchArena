import { z } from "zod";
export const offerInputSchema = z.object({ title: z.string().trim().min(1).max(200), priceCents: z.number().int().min(1).max(10_000_000), courseIds: z.array(z.uuid()).min(2).max(20).refine((ids) => new Set(ids).size === ids.length), status: z.enum(["draft", "published", "archived"]) }).strict();
export const offerSchema = offerInputSchema.extend({ _id: z.uuid(), creatorId: z.uuid(), version: z.number().int().positive(), createdAt: z.date(), updatedAt: z.date() });
export type Offer = z.infer<typeof offerSchema>;
export type OfferInput = z.infer<typeof offerInputSchema>;
export type OfferSummary = OfferInput & { id: string; version: number };
export type OfferCourse = { id: string; title: string; slug: string };
export type PublicOffer = { id: string; title: string; priceCents: number; currency: "EUR"; checkoutAvailable: boolean; courses: OfferCourse[] };
export function euroCents(value: string): number | null {
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().replace(",", ".").split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents <= 10_000_000 ? cents : null;
}
