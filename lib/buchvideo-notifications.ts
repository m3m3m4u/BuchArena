import type { ObjectId } from "mongodb";
import { getMessageConversationsCollection, getMessagesCollection, isDuplicateKeyError } from "@/lib/mongodb";
import { invalidateUnreadCountCache } from "@/lib/messages-unread-cache";

export function getBuchvideoReviewUrl(projectId: string) {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://bucharena.org").replace(/\/+$/, "");
  return `${baseUrl}/social-media/buchvideo?projekt=${projectId}`;
}

export async function deliverBuchvideoMessage({ messageId, createdAt, senderUsername, recipientUsername, subject, body }: {
  messageId: ObjectId;
  createdAt: Date;
  senderUsername: string;
  recipientUsername: string;
  subject: string;
  body: string;
}) {
  const messages = await getMessagesCollection();
  const message = await messages.findOneAndUpdate({ _id: messageId }, { $setOnInsert: {
    senderUsername, recipientUsername, subject, body, createdAt, threadId: messageId,
    read: false, deletedBySender: false, deletedByRecipient: false,
  } }, { upsert: true, returnDocument: "after" });
  if (!message) throw new Error("Die Buchvideo-Nachricht konnte nicht gespeichert werden.");

  const [userA, userB] = [senderUsername, recipientUsername].sort();
  const pair = { userA, userB };
  const conversations = await getMessageConversationsCollection();
  const messageFields = {
    latestMessageId: messageId, latestSender: senderUsername, latestRecipient: recipientUsername,
    latestSubject: message.subject, latestBody: message.body,
    latestCreatedAt: message.createdAt, updatedAt: message.createdAt,
    latestKooperationId: null, latestBookCoAuthorId: null,
  };
  try {
    await conversations.updateOne(pair, { $setOnInsert: { ...pair, ...messageFields, unreadForA: 0, unreadForB: 0 } }, { upsert: true });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
  const unread = userA === recipientUsername ? "unreadForA" : "unreadForB";
  const latestFields = Object.fromEntries(Object.entries(messageFields).map(([field, value]) => [
    field, { $cond: [{ $lte: ["$latestCreatedAt", message.createdAt] }, { $literal: value }, `$${field}`] },
  ]));
  // A retry can repair the conversation without counting the same message twice.
  await conversations.updateOne({ ...pair, buchvideoNoticeIds: { $ne: messageId } }, [{ $set: {
    ...latestFields,
    [unread]: { $add: [{ $ifNull: [`$${unread}`, 0] }, 1] },
    buchvideoNoticeIds: { $concatArrays: [{ $ifNull: ["$buchvideoNoticeIds", []] }, [messageId]] },
  } }]);
  invalidateUnreadCountCache(recipientUsername);
}
