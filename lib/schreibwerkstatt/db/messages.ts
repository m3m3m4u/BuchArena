import type { Db, Filter, Document } from "mongodb";
import type { Course, Creator, Enrollment, User } from "../domain/schemas";
import { MessageError, newMessageSchema, replyMessageSchema, type NewMessage, type MessageCourse, type ConversationDetail, type ConversationSummary, type MessageInbox } from "../domain/messages";
import type { DraftRecord } from "./drafts";
import { activeCourseFilter } from "./moderation";
import { escapedSearch } from "../domain/list-query";

type StoredMessage = { _id: string; sequence: number; senderId: string; senderName: string; text: string; createdAt: Date };
type Thread = {
  _id: string; initiatorId: string; initiatorName: string; target: "creator" | "admin";
  recipientId?: string; recipientName: string; courseId?: string; courseTitle: string | null;
  category: NewMessage["category"]; subject: string; initial: StoredMessage; nextSequence: number; readBy: Record<string, string>;
};
type Reply = StoredMessage & { threadId: string };
type SelectedThread = Thread & { latest: StoredMessage; unread: boolean };
const pageSize = 20;
const historyPageSize = 50;
const threads = (db: Db) => db.collection<Thread>("sw_message_threads");
const replies = (db: Db) => db.collection<Reply>("sw_message_replies");
function active(user: User) { if (user.disabledAt) throw new MessageError(403, "Dein Konto ist deaktiviert."); }
function visibility(user: User): Filter<Thread> {
  active(user);
  return { $or: [{ initiatorId: user._id }, { target: "creator", recipientId: user._id }, ...(user.roles.includes("admin") ? [{ target: "admin" as const }] : [])] };
}
const latestStages = (user: User): Document[] => [
  { $lookup: { from: "sw_message_replies", localField: "_id", foreignField: "threadId", pipeline: [{ $sort: { sequence: -1 } }, { $limit: 1 }], as: "lastReply" } },
  { $set: { latest: { $ifNull: [{ $arrayElemAt: ["$lastReply", 0] }, "$initial"] } } },
  { $set: { unread: { $and: [{ $ne: ["$latest.senderId", user._id] }, { $ne: [{ $ifNull: [`$readBy.${user._id}`, null] }, "$latest._id"] }] } } },
  { $unset: "lastReply" },
];
function summary(row: SelectedThread, user: User): ConversationSummary {
  return { id: row._id, subject: row.subject, category: row.category, courseTitle: row.courseTitle,
    counterpart: row.initiatorId === user._id ? row.recipientName : row.initiatorName,
    unread: row.unread, preview: row.latest.text.slice(0, 160), updatedAt: row.latest.createdAt.toISOString() };
}
async function selected(db: Db, user: User, id: string) {
  const [row] = await threads(db).aggregate<SelectedThread>([{ $match: { _id: id, ...visibility(user) } }, ...latestStages(user)]).toArray();
  if (!row) throw new MessageError(404, "Die Unterhaltung wurde nicht gefunden.");
  return row;
}
async function courseRecipient(db: Db, user: User, id: string) {
  active(user);
  if (!await db.collection<Enrollment>("sw_enrollments").findOne({ userId: user._id, courseId: id })) throw new MessageError(403, "Du kannst nur zu deinen belegten Kursen schreiben.");
  const draft = await db.collection<DraftRecord>("sw_course_drafts").findOne({ _id: id, ...activeCourseFilter, "publication.status": "published" });
  const course = draft ? null : await db.collection<Course>("sw_courses").findOne({ _id: id, ...activeCourseFilter, status: "published" });
  const creatorId = draft?.publication?.creatorId ?? course?.creatorId;
  const creator = creatorId ? await db.collection<Creator>("sw_creators").findOne({ _id: creatorId }) : null;
  const recipient = creator ? await db.collection<User>("sw_users").findOne({ _id: creator.userId, disabledAt: { $exists: false } }) : null;
  if (!creator || !recipient) throw new MessageError(404, "Der Kursersteller ist derzeit nicht erreichbar.");
  if (recipient._id === user._id) throw new MessageError(400, "Du kannst dir selbst keine Nachricht senden.");
  return { recipient, creator, title: draft?.publication?.snapshot.title ?? course!.title };
}
export async function listMessageCourses(db: Db, user: User, query: { offset: number; q: string; courseId?: string }) {
  active(user);
  if (query.courseId) {
    const { creator, title } = await courseRecipient(db, user, query.courseId);
    return { courses: [{ id: query.courseId, title, creatorName: creator.name }], total: 1, nextOffset: null };
  }
  const [result] = await db.collection<Enrollment>("sw_enrollments").aggregate<{ courses: MessageCourse[]; total: { value: number }[] }>([
    { $match: { userId: user._id } },
    { $lookup: { from: "sw_course_drafts", localField: "courseId", foreignField: "_id", pipeline: [{ $match: { ...activeCourseFilter, "publication.status": "published" } }], as: "draft" } },
    { $lookup: { from: "sw_courses", localField: "courseId", foreignField: "_id", pipeline: [{ $match: { ...activeCourseFilter, status: "published" } }], as: "course" } },
    { $set: { creatorId: { $ifNull: [{ $arrayElemAt: ["$draft.publication.creatorId", 0] }, { $arrayElemAt: ["$course.creatorId", 0] }] }, title: { $ifNull: [{ $arrayElemAt: ["$draft.publication.snapshot.title", 0] }, { $arrayElemAt: ["$course.title", 0] }] } } },
    { $lookup: { from: "sw_creators", localField: "creatorId", foreignField: "_id", as: "creator" } },
    { $lookup: { from: "sw_users", localField: "creator.userId", foreignField: "_id", as: "owner" } },
    { $match: { "owner.0": { $exists: true }, "owner.disabledAt": { $exists: false }, "owner._id": { $ne: user._id }, ...(query.q ? { title: { $regex: escapedSearch(query.q), $options: "i" } } : {}) } },
    { $facet: { courses: [{ $sort: { title: 1, courseId: 1 } }, { $skip: query.offset }, { $limit: pageSize }, { $project: { _id: 0, id: "$courseId", title: 1, creatorName: { $arrayElemAt: ["$creator.name", 0] } } }], total: [{ $count: "value" }] } },
  ]).toArray();
  const total = result?.total[0]?.value ?? 0;
  return { courses: result?.courses ?? [], total, nextOffset: query.offset + pageSize < total ? query.offset + pageSize : null };
}
export async function createConversation(db: Db, user: User, input: NewMessage) {
  active(user);
  const value = newMessageSchema.parse(input);
  let recipientId: string | undefined; let recipientName = "Administration"; let courseTitle: string | null = null;
  if (value.target === "admin") {
    if (user.managedByUserId || !user.roles.some(role => role === "creator" || role === "admin")) throw new MessageError(403, "Nur Kursersteller können an die Administration schreiben.");
  } else {
    const course = await courseRecipient(db, user, value.courseId);
    recipientId = course.recipient._id; recipientName = course.creator.name; courseTitle = course.title;
  }
  const id = crypto.randomUUID();
  const row: Thread = { _id: id, initiatorId: user._id, initiatorName: user.name, target: value.target, recipientName,
    ...(recipientId ? { recipientId } : {}), ...(value.target === "creator" ? { courseId: value.courseId } : {}), courseTitle,
    category: value.category, subject: value.subject, nextSequence: 0, initial: { _id: id, sequence: 0, senderId: user._id, senderName: user.name, text: value.text, createdAt: new Date() }, readBy: { [user._id]: id } };
  // The initial message and conversation are saved atomically in one document.
  await Promise.all([
    threads(db).createIndex({ initiatorId: 1 }),
    threads(db).createIndex({ target: 1, recipientId: 1 }),
    replies(db).createIndex({ threadId: 1, sequence: -1 }, { unique: true }),
  ]);
  await threads(db).insertOne(row);
  return { id };
}
export async function listConversations(db: Db, user: User, page = 1): Promise<MessageInbox> {
  const [result] = await threads(db).aggregate<{ rows: SelectedThread[]; total: { value: number }[]; unread: { value: number }[] }>([
    { $match: visibility(user) }, ...latestStages(user),
    { $facet: { rows: [{ $sort: { "latest.createdAt": -1, _id: -1 } }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }], total: [{ $count: "value" }], unread: [{ $match: { unread: true } }, { $count: "value" }] } },
  ]).toArray();
  return { threads: (result?.rows ?? []).map(row => summary(row, user)), total: result?.total[0]?.value ?? 0, unreadCount: result?.unread[0]?.value ?? 0, page, pageSize };
}
export async function readConversation(db: Db, user: User, id: string, page = 1): Promise<ConversationDetail> {
  const row = await selected(db, user, id);
  // Snapshot the latest reply so pagination and read receipts cannot swallow a concurrent arrival.
  const filter: Filter<Reply> = { threadId: id, sequence: { $lte: row.latest.sequence } };
  const [count, history] = await Promise.all([
    replies(db).countDocuments(filter),
    replies(db).find(filter).sort({ sequence: -1 }).skip((page - 1) * historyPageSize).limit(historyPageSize).toArray(),
  ]);
  const offset = (page - 1) * historyPageSize;
  const items: StoredMessage[] = [...history];
  if (offset <= count && count < offset + historyPageSize) items.push(row.initial);
  return { thread: summary(row, user), messages: items.reverse().map(item => ({ id: item._id, senderName: item.senderName, own: item.senderId === user._id, text: item.text, createdAt: item.createdAt.toISOString() })), page, pageSize: historyPageSize, total: count + 1, latestMessageId: row.latest._id };
}
export async function replyToConversation(db: Db, user: User, id: string, input: { text: string }) {
  const value = replyMessageSchema.parse(input);
  const row = await threads(db).findOneAndUpdate({ _id: id, ...visibility(user) }, { $inc: { nextSequence: 1 } }, { returnDocument: "after" });
  if (!row) throw new MessageError(404, "Die Unterhaltung wurde nicht gefunden.");
  const messageId = crypto.randomUUID();
  await replies(db).insertOne({ _id: messageId, threadId: id, sequence: row.nextSequence, senderId: user._id, senderName: user.name, text: value.text, createdAt: new Date() });
  return { id: messageId };
}
export async function markConversationRead(db: Db, user: User, id: string, messageId: string) {
  const row = await selected(db, user, id);
  // Only acknowledge the latest message actually displayed by the client.
  if (row.latest._id === messageId) await threads(db).updateOne({ _id: id, ...visibility(user) }, { $set: { [`readBy.${user._id}`]: messageId } });
}
