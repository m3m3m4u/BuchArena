export const runtime = "nodejs";
import { z } from "zod";
import { apiError, RequestError, requireOrigin, requireUser, readBody } from "@/lib/schreibwerkstatt/api";
import { hasPermission } from "@/lib/schreibwerkstatt/domain/access";
import { currentUser } from "@/lib/schreibwerkstatt/auth";
import { getSwDatabase } from "@/lib/schreibwerkstatt/db/client";
import { isPreviewMedia, isEnrolledMedia, isPublicBranding } from "@/lib/schreibwerkstatt/db/media";
import { mediaSchema, type Creator, type Media } from "@/lib/schreibwerkstatt/domain/schemas";
import { webdavRequest } from "@/lib/schreibwerkstatt/webdav";
import { mediaPatchSchema } from "@/lib/schreibwerkstatt/domain/media-library";
import { imageCacheKey, imageFileCache, imageResponse, readImageBody } from "@/lib/schreibwerkstatt/image-cache";
import { hasMediaSignature, isInlineSafeDownload, uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import { MediaStorageError } from "@/lib/schreibwerkstatt/domain/media-storage";
import { readImageReplica, storeImageReplica } from "@/lib/schreibwerkstatt/db/image-replicas";
import { optimizedImage } from "@/lib/schreibwerkstatt/db/image-variants";
import { isImageWidth } from "@/lib/schreibwerkstatt/domain/image-variant";
import { logFailure } from "@/lib/schreibwerkstatt/diagnostics";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireOrigin(request);
    const user = await requireUser(request);
    if (!hasPermission({ userId: user._id, roles: user.roles }, "course:create")) throw new RequestError(403);
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const input = mediaPatchSchema.safeParse(await readBody(request));
    if (!input.success) throw new RequestError(400);
    const db = await getSwDatabase();
    const creator = await db.collection<Creator>("sw_creators").findOne({ userId: user._id });
    if (!creator) throw new RequestError(403);
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(input.data.updatedAt) + 1));
    const item = await db.collection<Media>("sw_media").findOneAndUpdate({ _id: id, creatorId: creator._id, updatedAt: new Date(input.data.updatedAt) }, { $set: { updatedAt, ...(input.data.name !== undefined ? { originalName: input.data.name } : {}), ...(input.data.archived !== undefined ? { archived: input.data.archived } : {}) } }, { returnDocument: "after" });
    if (!item) throw new RequestError(await db.collection<Media>("sw_media").findOne({ _id: id, creatorId: creator._id }) ? 409 : 404);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}

async function serve(request: Request, context: { params: Promise<{ id: string }> }, head = false) {
  try {
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new RequestError(404);
    const db = await getSwDatabase();
    const record = await db.collection<Media>("sw_media").findOne({ _id: id });
    if (!record) throw new RequestError(404);
    const media = mediaSchema.parse(record);
    if (!(await isPublicBranding(db, media)) && !(await isPreviewMedia(db, media))) {
      const user = await currentUser(request.headers);
      if (!user || (!user.roles.includes("admin") && !(await db.collection<Creator>("sw_creators").findOne({ _id: media.creatorId, userId: user._id })) && !(await isEnrolledMedia(db, media, user._id)))) throw new RequestError(404);
    }
    const range = request.headers.get("range");
    if (range && (range.length > 100 || !/^bytes=(?:\d+-\d*|-\d+)$/.test(range))) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.sizeBytes}`, "Cache-Control": "no-store" } });
    // Access above is checked even for cached files, including withdrawn courses.
    if (media.kind === "image") {
      let original: Promise<Uint8Array> | undefined;
      const loadOriginal = () => original ??= (async () => {
        const bytes = await imageFileCache.getOrLoad(imageCacheKey(media), media.sizeBytes, async () => {
          const replica = await readImageReplica(db, media);
          if (replica) return replica;
          // An interrupted browser request must not cancel a fill shared by other readers.
          const response = await webdavRequest(media.storageKey, { method: "GET", signal: AbortSignal.timeout(60_000) });
          if (response.status !== 200) { await response.body?.cancel(); throw new RequestError(response.status === 404 ? 404 : 503); }
          const image = await readImageBody(response, media.sizeBytes);
          if (!hasMediaSignature(image, media.mimeType as UploadMime)) throw new MediaStorageError("read");
          return image;
        });
        // Backfill existing disk-cache images as well as newly fetched originals.
        await storeImageReplica(db, media, bytes);
        return bytes;
      })();
      const widthParam = new URL(request.url).searchParams.get("w");
      if (widthParam !== null) {
        const width = Number(widthParam);
        if (!isImageWidth(width) || String(width) !== widthParam) throw new RequestError(400);
        const variant = await optimizedImage(db, media, width, loadOriginal).catch(error => {
          logFailure("media-image-variant", error);
          return null;
        });
        // A readable original remains available even if conversion is unsupported.
        if (!variant) return imageResponse(await loadOriginal(), media.mimeType, range, head);
        const headers = { "Cache-Control": "private, no-cache", ETag: variant.etag, Vary: "Cookie", "X-Content-Type-Options": "nosniff" };
        // Revalidate only after the current authorization check, so withdrawals
        // and user/course suspensions revoke browser-cached variants immediately.
        if (!range && request.headers.get("if-none-match")?.split(",").some(value => value.trim() === variant.etag)) return new Response(null, { status: 304, headers });
        const response = imageResponse(variant.bytes, "image/webp", range, head);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
        return response;
      }
      const bytes = await loadOriginal();
      return imageResponse(bytes, media.mimeType, range, head);
    }
    const upstream = await webdavRequest(media.storageKey, { method: head ? "HEAD" : "GET", headers: range ? { Range: range } : {}, signal: request.signal });
    if (![200, 206, 416].includes(upstream.status)) { await upstream.body?.cancel(); throw new RequestError(upstream.status === 404 ? 404 : 503); }
    const headers = new Headers({ "Content-Type": media.mimeType, "Cache-Control": "private, no-store", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" });
    if (media.kind === "download") {
      const forceDownload = new URL(request.url).searchParams.get("download") === "1";
      const disposition = forceDownload || !isInlineSafeDownload(media.mimeType) ? "attachment" : "inline";
      const fallbackExt = Object.hasOwn(uploadTypes, media.mimeType) ? uploadTypes[media.mimeType as UploadMime].extension : "bin";
      const asciiFallback = media.originalName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^[._]+|[._]+$/g, "").slice(0, 120) || `download.${fallbackExt}`;
      headers.set("Content-Disposition", `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(media.originalName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`)}`);
      headers.set("Content-Security-Policy", "sandbox");
    }
    for (const name of ["content-length", "content-range"]) { const value = upstream.headers.get(name); if (value) headers.set(name, value); }
    return new Response(head ? null : upstream.body, { status: upstream.status, headers });
  } catch (error) { return apiError(error); }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { return serve(request, context); }
export async function HEAD(request: Request, context: { params: Promise<{ id: string }> }) { return serve(request, context, true); }
