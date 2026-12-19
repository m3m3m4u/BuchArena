import { createHash } from "node:crypto";
import { Binary, type Db } from "mongodb";
import type { Media } from "../domain/schemas";
import { hasMediaSignature, type UploadMime } from "../domain/media-upload";

type ImageIdentity = Pick<Media, "_id" | "storageKey" | "sizeBytes" | "mimeType" | "createdAt">;
type Replica = { _id: string; mediaId: string; size: number; mimeType: string; sha256: string; chunks: number; createdAt: Date };
type Chunk = { _id: string; imageKey: string; sha256: string; index: number; data: Binary };
const chunkBytes = 1_000_000;
const maxImageBytes = 20_000_000;
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
// This identity belongs to the database's immutable media record, independently
// of app instances, temporary directories and WebDAV connection configuration.
export const imageReplicaKey = (media: ImageIdentity) => digest(Buffer.from(JSON.stringify([media._id, media.storageKey, media.sizeBytes, media.mimeType, media.createdAt.toISOString()])));
const validSize = (size: number) => Number.isSafeInteger(size) && size > 0 && size <= maxImageBytes;

/** Private durable copy. Callers must authorize against current media references first. */
export async function readImageReplica(db: Db, media: ImageIdentity): Promise<Uint8Array | null> {
  if (!validSize(media.sizeBytes) || !media.mimeType.startsWith("image/")) return null;
  try {
    const key = imageReplicaKey(media);
    const row = await db.collection<Replica>("sw_image_replicas").findOne({ _id: key });
    const invalid = async () => {
      if (row) await db.collection<Replica>("sw_image_replicas").deleteOne({ _id: key, sha256: row.sha256 });
      return null;
    };
    const count = Math.ceil(media.sizeBytes / chunkBytes);
    if (!row) return null;
    if (row.mediaId !== media._id || row.size !== media.sizeBytes || row.mimeType !== media.mimeType || row.chunks !== count || !/^[a-f0-9]{64}$/.test(row.sha256)) return await invalid();
    const rows = await db.collection<Chunk>("sw_image_replica_chunks").find({ imageKey: key, sha256: row.sha256 }).sort({ index: 1 }).limit(count + 1).toArray();
    if (rows.length !== count || rows.some((chunk, index) => chunk.index !== index || !(chunk.data instanceof Binary) || chunk.data.length() !== Math.min(chunkBytes, media.sizeBytes - index * chunkBytes))) return await invalid();
    const bytes = Buffer.concat(rows.map(chunk => chunk.data.value()), media.sizeBytes);
    if (digest(bytes) === row.sha256 && hasMediaSignature(bytes, media.mimeType as UploadMime)) return bytes;
    return await invalid();
  } catch { return null; }
}

/** Chunks keep even 20 MB uploads below MongoDB's 16 MiB document limit. The
 * manifest is committed only after every chunk; interrupted writes stay unreadable.
 * Storage is idempotent, and a failed replica never breaks a healthy image read.
 */
export async function storeImageReplica(db: Db, media: ImageIdentity, bytes: Uint8Array): Promise<boolean> {
  if (!validSize(media.sizeBytes) || !media.mimeType.startsWith("image/") || bytes.byteLength !== media.sizeBytes || !hasMediaSignature(bytes, media.mimeType as UploadMime)) return false;
  try {
    const key = imageReplicaKey(media);
    const sha256 = digest(bytes);
    const replicas = db.collection<Replica>("sw_image_replicas");
    const existing = await replicas.findOne({ _id: key }, { projection: { sha256: 1 } });
    if (existing?.sha256 === sha256) return true;
    const count = Math.ceil(bytes.byteLength / chunkBytes);
    const chunks = db.collection<Chunk>("sw_image_replica_chunks");
    await chunks.createIndex({ imageKey: 1, sha256: 1, index: 1 }, { unique: true });
    await chunks.bulkWrite(Array.from({ length: count }, (_, index) => {
      const chunk: Chunk = { _id: `${key}:${sha256}:${index}`, imageKey: key, sha256, index, data: new Binary(Buffer.from(bytes.subarray(index * chunkBytes, (index + 1) * chunkBytes))) };
      return { updateOne: { filter: { _id: chunk._id }, update: { $set: chunk }, upsert: true } };
    }));
    await replicas.updateOne({ _id: key }, { $set: { mediaId: media._id, size: bytes.byteLength, mimeType: media.mimeType, sha256, chunks: count, createdAt: new Date() } }, { upsert: true });
    return true;
  } catch { return false; }
}
