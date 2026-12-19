import { z } from "zod";
export const mediaItemSchema = z.object({ id: z.uuid(), name: z.string(), kind: z.enum(["image", "video", "download"]), mimeType: z.string(), sizeBytes: z.number().nonnegative(), archived: z.boolean(), updatedAt: z.iso.datetime() });
export type MediaItem = z.infer<typeof mediaItemSchema>;
export const mediaListSchema = z.object({ items: z.array(mediaItemSchema), nextCursor: z.string().nullable() });
export const mediaPatchSchema = z.object({ updatedAt: z.iso.datetime(), name: z.string().trim().min(1).max(255).refine((value) => !/[\u0000-\u001f\u007f]/.test(value)).optional(), archived: z.boolean().optional() }).strict().refine((value) => value.name !== undefined || value.archived !== undefined);
