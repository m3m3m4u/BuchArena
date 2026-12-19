import type { Db } from "mongodb";
import { randomUUID } from "node:crypto";
import { MediaQuotaError } from "../domain/media-storage";

type Reservation = { id: string; bytes: number; expiresAt: Date };
type Quota = { _id: string; usedBytes: number; reservations: Reservation[] };
export function mediaQuotaSettings(env = process.env) {
  const limit = (name: string, fallback: number, maximum: number) => {
    const value = Number(env[name]);
    return Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
  };
  return { bytes: limit("MEDIA_STORAGE_MAX_BYTES", 10_000_000_000, 1_000_000_000_000), concurrent: limit("MEDIA_UPLOAD_CONCURRENCY", 3, 20) };
}

/** Database reservations cover all server processes and reserve unknown lengths
 * at the file type's maximum. Archived media continues to consume storage. */
export async function reserveMediaUpload(db: Db, creatorId: string, bytes: number) {
  const settings = mediaQuotaSettings();
  if (bytes > settings.bytes) throw new MediaQuotaError("storage");
  const collection = db.collection<Quota>("sw_media_upload_quotas");
  const [usage] = await db.collection("sw_media").aggregate<{ bytes: number }>([
    { $match: { creatorId } }, { $group: { _id: null, bytes: { $sum: "$sizeBytes" } } },
  ]).toArray();
  try { await collection.updateOne({ _id: creatorId }, { $setOnInsert: { usedBytes: usage?.bytes ?? 0, reservations: [] } }, { upsert: true }); }
  catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error; }
  // A crashed upload may already have written its file. Charge its reservation
  // conservatively instead of freeing capacity that might still be occupied.
  const now = new Date();
  await collection.updateOne({ _id: creatorId }, [{ $set: {
    usedBytes: { $add: ["$usedBytes", { $sum: { $map: { input: { $filter: { input: "$reservations", as: "item", cond: { $lte: ["$$item.expiresAt", now] } } }, as: "item", in: "$$item.bytes" } } }] },
    reservations: { $filter: { input: "$reservations", as: "item", cond: { $gt: ["$$item.expiresAt", now] } } },
  } }]);
  const reservation = { id: randomUUID(), bytes, expiresAt: new Date(Date.now() + 11 * 60_000) };
  const result = await collection.findOneAndUpdate({ _id: creatorId, $expr: { $and: [
    { $lt: [{ $size: "$reservations" }, settings.concurrent] },
    { $lte: [{ $add: ["$usedBytes", { $sum: "$reservations.bytes" }, bytes] }, settings.bytes] },
  ] } }, { $push: { reservations: reservation } }, { returnDocument: "after" });
  if (!result) {
    const current = await collection.findOne({ _id: creatorId });
    throw new MediaQuotaError((current?.reservations.length ?? 0) >= settings.concurrent ? "parallel" : "storage");
  }
  return {
    finish: async (actualBytes = 0) => {
      await collection.updateOne({ _id: creatorId, "reservations.id": reservation.id }, { $inc: { usedBytes: actualBytes }, $pull: { reservations: { id: reservation.id } } });
    },
  };
}
