import { createHash } from "node:crypto";
import { Binary, type Db, type MongoClient } from "mongodb";
import sharp from "sharp";
import type { Media } from "../domain/schemas";
import { isImageWidth, type ImageWidth } from "../domain/image-variant";
import { imageReplicaKey } from "./image-replicas";

type Identity = Pick<Media, "_id" | "storageKey" | "sizeBytes" | "mimeType" | "createdAt">;
type Variant = { _id: string; mediaId: string; width: number; sha256: string; data: Binary };
export type OptimizedImage = { bytes: Uint8Array; etag: string };
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const maxVariantBytes = 8_000_000;
const pending = new Map<string, Promise<OptimizedImage>>();
const databaseIds = new WeakMap<MongoClient, number>();
let nextDatabaseId = 0;
let active = 0;
const waiting: (() => void)[] = [];
async function transform(loadOriginal: () => Promise<Uint8Array>, width: ImageWidth) {
  if (active >= 2) await new Promise<void>(resolve => waiting.push(resolve));
  else active++;
  try {
    const bytes = await loadOriginal();
    return await sharp(bytes, { limitInputPixels: 40_000_000, animated: true })
      .rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, effort: 4 }).timeout({ seconds: 10 }).toBuffer();
  } finally {
    const next = waiting.shift();
    if (next) next(); else active--;
  }
}
const validWebp = (bytes: Uint8Array) => bytes.byteLength >= 12 && bytes.byteLength <= maxVariantBytes && Buffer.from(bytes.subarray(0, 4)).toString() === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString() === "WEBP";

/** Authorize before calling. Read a small durable variant before loading the original. */
export async function optimizedImage(db: Db, media: Identity, width: ImageWidth, loadOriginal: () => Promise<Uint8Array>): Promise<OptimizedImage> {
  if (!isImageWidth(width) || !media.mimeType.startsWith("image/")) throw new Error("INVALID_IMAGE_VARIANT");
  const key = `${imageReplicaKey(media)}:webp-v2:${width}`;
  // Separate MongoDB connections/databases must never share in-flight images.
  if (!databaseIds.has(db.client)) databaseIds.set(db.client, ++nextDatabaseId);
  const pendingKey = `${databaseIds.get(db.client)}:${db.databaseName}:${key}`;
  const existing = pending.get(pendingKey);
  if (existing) return existing;
  if (pending.size >= 32) throw new Error("IMAGE_VARIANTS_BUSY");
  const task = (async () => {
    const collection = db.collection<Variant>("sw_image_variants");
    const row = await collection.findOne({ _id: key });
    if (row?.data instanceof Binary) {
      const bytes = row.data.value();
      if (row.mediaId === media._id && row.width === width && validWebp(bytes) && digest(bytes) === row.sha256) return { bytes, etag: `"${row.sha256}"` };
    }
    const bytes = await transform(loadOriginal, width);
    if (!validWebp(bytes)) throw new Error("INVALID_IMAGE_VARIANT");
    const sha256 = digest(bytes);
    // Failure to persist must not prevent serving the successfully optimized image.
    try { await collection.updateOne({ _id: key }, { $set: { mediaId: media._id, width, sha256, data: new Binary(bytes) } }, { upsert: true }); } catch {}
    return { bytes, etag: `"${sha256}"` };
  })();
  pending.set(pendingKey, task);
  try { return await task; } finally { pending.delete(pendingKey); }
}
