export const runtime = "nodejs";
import { apiError, RequestError, requireOrigin, requireUser } from "@/lib/schreibwerkstatt/api";
import { hasPermission } from "@/lib/schreibwerkstatt/domain/access";
import { mediaSchema } from "@/lib/schreibwerkstatt/domain/schemas";
import { hasMediaSignature, resolveUploadMime, uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import { MediaStorageError } from "@/lib/schreibwerkstatt/domain/media-storage";
import { getCollections } from "@/lib/schreibwerkstatt/db/collections";
import { ensureMediaDirectory, webdavRequest } from "@/lib/schreibwerkstatt/webdav";
import { z } from "zod";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { reserveMediaUpload } from "@/lib/schreibwerkstatt/db/media-quota";
import { logFailure } from "@/lib/schreibwerkstatt/diagnostics";
import { imageCacheKey, imageFileCache } from "@/lib/schreibwerkstatt/image-cache";
import { storeImageReplica } from "@/lib/schreibwerkstatt/db/image-replicas";
import { optimizedImage } from "@/lib/schreibwerkstatt/db/image-variants";
import { after } from "next/server";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    if (!hasPermission({ userId: user._id, roles: user.roles }, "course:create")) throw new RequestError(403);
    const collections = await getCollections();
    const creator = await collections.creators.findOne({ userId: user._id });
    if (!creator) throw new RequestError(403);
    const query = z.object({ kind: z.enum(["image", "video", "download"]).optional(), q: z.string().max(100).optional(), archived: z.enum(["0", "1"]).optional(), cursor: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z_[0-9a-f-]{36}$/).optional() }).strict().safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) throw new RequestError(400);
    const { kind, q, archived, cursor } = query.data;
    const createdAt = cursor ? new Date(cursor.slice(0, 24)) : null;
    if (createdAt && !Number.isFinite(createdAt.getTime())) throw new RequestError(400);
    const rows = await collections.media.find({ creatorId: creator._id, ...(kind ? { kind } : {}), archived: archived === "1" ? true : { $ne: true }, ...(q ? { originalName: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } } : {}), ...(cursor && createdAt ? { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: cursor.slice(25) } }] } : {}) }).sort({ createdAt: -1, _id: -1 }).limit(51).toArray();
    const page = rows.slice(0, 50).map((row) => mediaSchema.parse(row));
    const last = page.at(-1);
    return Response.json({ items: page.map((row) => ({ id: row._id, name: row.originalName, kind: row.kind, mimeType: row.mimeType, sizeBytes: row.sizeBytes, archived: row.archived, updatedAt: row.updatedAt.toISOString() })), nextCursor: rows.length > 50 && last ? `${last.createdAt.toISOString()}_${last._id}` : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  let cleanupKey: string | undefined;
  let reservation: Awaited<ReturnType<typeof reserveMediaUpload>> | undefined;
  let committed = false;
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    if (!hasPermission({ userId: user._id, roles: user.roles }, "course:create")) throw new RequestError(403);
    const rawMime = request.headers.get("content-type") || "";
    let name: string;
    try { name = decodeURIComponent(request.headers.get("x-file-name") || ""); } catch { throw new RequestError(400); }
    if (!name || name.length > 255 || [...name].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) throw new RequestError(400);
    const mimeType = resolveUploadMime(name, rawMime);
    if (!mimeType) throw new RequestError(415);
    const spec = uploadTypes[mimeType];
    const length = request.headers.get("content-length");
    if (length && (!/^\d+$/.test(length) || Number(length) > spec.maxBytes)) throw new RequestError(413);
    if (!request.body) throw new RequestError(400);
    const collections = await getCollections();
    const creator = await collections.creators.findOne({ userId: user._id });
    if (!creator) throw new RequestError(403);
    reservation = await reserveMediaUpload(await getSwDatabase(), creator._id, length === null ? spec.maxBytes : Number(length));
    const id = crypto.randomUUID();
    const storageKey = `${spec.directory}/${creator._id}/${id}.${spec.extension}`;
    await ensureMediaDirectory(spec.directory, creator._id);
    let sizeBytes = 0;
    let prefix = new Uint8Array(0);
    let checked = false;
    let validationError: RequestError | undefined;
    const imageChunks: Uint8Array[] | undefined = spec.kind === "image" ? [] : undefined;
    const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        sizeBytes += chunk.byteLength;
        if (sizeBytes > spec.maxBytes) { validationError = new RequestError(413); throw validationError; }
        imageChunks?.push(new Uint8Array(chunk));
        if (checked) { controller.enqueue(chunk); return; }
        const needed = Math.min(12 - prefix.length, chunk.length);
        const next = new Uint8Array(prefix.length + needed);
        next.set(prefix); next.set(chunk.subarray(0, needed), prefix.length); prefix = next;
        if (prefix.length < 12) return;
        if (!hasMediaSignature(prefix, mimeType)) { validationError = new RequestError(415); throw validationError; }
        checked = true;
        controller.enqueue(prefix);
        if (chunk.length > needed) controller.enqueue(chunk.subarray(needed));
      },
      flush(controller) {
        if (!checked && prefix.length > 0) {
          if (!hasMediaSignature(prefix, mimeType)) { validationError = new RequestError(415); throw validationError; }
          checked = true;
          controller.enqueue(prefix);
        }
        if (!checked || (length !== null && sizeBytes !== Number(length))) { validationError = new RequestError(400); throw validationError; }
      },
    }));
    cleanupKey = storageKey;
    let response: Response;
    try {
      response = await webdavRequest(storageKey, { method: "PUT", headers: { "Content-Type": mimeType, "If-None-Match": "*" }, body: stream, duplex: "half", signal: AbortSignal.any([request.signal, AbortSignal.timeout(600_000)]) });
    } catch (error) { throw validationError ?? error; }
    if (response.status === 412) cleanupKey = undefined;
    await response.arrayBuffer();
    if (!response.ok) throw new MediaStorageError("upload", response.status);
    const now = new Date();
    const media = mediaSchema.parse({ _id: id, creatorId: creator._id, kind: spec.kind, storageKey, originalName: name, mimeType, sizeBytes, language: "de", reviewStatus: "pending", createdAt: now, updatedAt: now });
    await collections.media.insertOne(media);
    committed = true;
    cleanupKey = undefined;
    await reservation.finish(sizeBytes);
    reservation = undefined;
    if (imageChunks) {
      const bytes = Buffer.concat(imageChunks, sizeBytes);
      await imageFileCache.put(imageCacheKey(media), bytes);
      const db = await getSwDatabase();
      await storeImageReplica(db, media, bytes);
      // Prepare the tiny preview and common logo, card and retina sizes after upload.
      after(async () => {
        try {
          for (const width of [64, 160, 480, 960] as const) await optimizedImage(db, media, width, async () => bytes);
        } catch (error) { logFailure("media-image-preparation", error); }
      });
    }
    return Response.json({ id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
  finally {
    if (reservation && !committed) try { await reservation.finish(); } catch (error) { logFailure("media-quota-release", error); }
    if (cleanupKey) {
      try { const response = await webdavRequest(cleanupKey, { method: "DELETE", signal: AbortSignal.timeout(15000) }); await response.arrayBuffer(); } catch { /* Never replace the upload error with a cleanup error. */ }
    }
  }
}
