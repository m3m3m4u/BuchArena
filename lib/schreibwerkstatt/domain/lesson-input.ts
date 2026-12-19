import { randomId } from "../random-id";
import { z } from "zod";
import { emptyDocument, richTextDocumentSchema } from "./rich-text";
import { videoSource } from "./video-source";

export function isMediaUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}
export const isVideoUrl = (value: string) => videoSource(value) !== null;

const mediaSource = { id: z.uuid(), title: z.string().max(200), url: z.string().max(2048), mediaId: z.uuid().optional() };

export const lessonInputSchema = z.discriminatedUnion("type", [
  z.object({ id: z.uuid(), type: z.literal("richText"), title: z.string().max(200), document: richTextDocumentSchema }),
  z.object({
    id: z.uuid(), type: z.literal("video"), title: z.string().max(200),
    url: z.string().max(2048),
    mediaId: z.uuid().optional(), transcript: z.string().max(100000),
    durationSeconds: z.number().finite().positive().max(604800).optional(),
  }).refine((block) => !block.mediaId || !block.url, "ambiguous_video_source"),
  z.object({ ...mediaSource, type: z.literal("image"), alt: z.string().max(1000), caption: z.string().max(2000) }).refine((block) => !block.mediaId || !block.url, "ambiguous_image_source"),
  z.object({ ...mediaSource, type: z.literal("pdf"), description: z.string().max(2000) }).refine((block) => !block.mediaId || !block.url, "ambiguous_pdf_source"),
]);
export type LessonInput = z.infer<typeof lessonInputSchema>;
export type VideoInput = Extract<LessonInput, { type: "video" }>;
export type MediaInput = Exclude<LessonInput, { type: "richText" }>;

export function createLessonInput(type: LessonInput["type"]): LessonInput {
  const base = { id: randomId(), title: "" };
  switch (type) {
    case "richText": return { ...base, type, document: emptyDocument };
    case "video": return { ...base, type, url: "", transcript: "" };
    case "image": return { ...base, type, url: "", alt: "", caption: "" };
    case "pdf": return { ...base, type, url: "", description: "" };
  }
}

function hasText(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const node = value as { text?: unknown; content?: unknown };
  return (typeof node.text === "string" && Boolean(node.text.trim())) || (Array.isArray(node.content) && node.content.some(hasText));
}

export function isLessonInputReady(block: LessonInput): boolean {
  if (block.type === "richText") return hasText(block.document);
  return Boolean(block.mediaId || (block.type === "video" ? isVideoUrl(block.url) : isMediaUrl(block.url))) && (block.type !== "image" || Boolean(block.alt.trim()));
}
