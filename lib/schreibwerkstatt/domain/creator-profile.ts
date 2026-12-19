import { z } from "zod";

export const socialKeys = ["website", "youtube", "instagram", "linkedin", "x", "tiktok"] as const;
const link = z.url({ protocol: /^https?$/ }).max(2048).optional();
export const creatorProfileInputSchema = z.object({
  name: z.string().trim().min(1).max(120), bio: z.string().trim().max(4000),
  logoMediaId: z.uuid().optional(),
  socialLinks: z.object({ website: link, youtube: link, instagram: link, linkedin: link, x: link, tiktok: link }).strict(),
}).strict();
export const creatorProfileSchema = creatorProfileInputSchema.extend({ slug: z.string(), updatedAt: z.iso.datetime() });
export type CreatorProfile = z.infer<typeof creatorProfileSchema>;
