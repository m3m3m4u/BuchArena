import { z } from "zod";

export const messageCategories = {
  problem: "Problem oder Fehler melden",
  suggestion: "Verbesserungsvorschläge",
  question: "Fragen",
} as const;
export const messageTextSchema = z.string().trim().min(1).max(5000);
const content = { category: z.enum(["problem", "suggestion", "question"]), subject: z.string().trim().min(1).max(160), text: messageTextSchema };
export const newMessageSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("creator"), courseId: z.uuid(), ...content }).strict(),
  z.object({ target: z.literal("admin"), ...content }).strict(),
]);
export const replyMessageSchema = z.object({ text: messageTextSchema }).strict();
export const readMessageSchema = z.object({ messageId: z.uuid() }).strict();
export const messagePageSchema = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict();
export const messageCoursesQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  q: z.string().trim().max(200).default(""), courseId: z.uuid().optional(),
}).strict();
export type NewMessage = z.infer<typeof newMessageSchema>;
export type MessageCourse = { id: string; title: string; creatorName: string };
export type ConversationMessage = { id: string; senderName: string; own: boolean; text: string; createdAt: string };
export type ConversationSummary = {
  id: string; category: keyof typeof messageCategories; subject: string;
  courseTitle: string | null; counterpart: string; unread: boolean;
  preview: string; updatedAt: string;
};
export type MessageInbox = { threads: ConversationSummary[]; total: number; unreadCount: number; page: number; pageSize: number };
export type ConversationDetail = { thread: ConversationSummary; messages: ConversationMessage[]; page: number; pageSize: number; total: number; latestMessageId: string };
export class MessageError extends Error {
  status: 400 | 403 | 404;
  constructor(status: 400 | 403 | 404, message: string) { super(message); this.status = status; }
}
