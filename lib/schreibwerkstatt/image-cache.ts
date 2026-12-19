import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Media } from "./domain/schemas";
import { MediaStorageError } from "./domain/media-storage";

const maxImageBytes = 20_000_000;

export function imageCacheKey(media: Pick<Media, "_id" | "storageKey" | "sizeBytes" | "createdAt">, namespace = `${process.env.WEBDAV_URL}\n${process.env.WEBDAV_USERNAME}`): string {
  return createHash("sha256").update(JSON.stringify([namespace, media._id, media.storageKey, media.sizeBytes, media.createdAt.toISOString()])).digest("hex");
}

/** Private, bounded cache of immutable image files. Authorize before every read. */
export class ImageFileCache {
  private pending = new Map<string, Promise<Uint8Array>>();
  private writes = Promise.resolve();

  private directory: string;
  private maxBytes: number;
  private maxEntries: number;

  constructor(directory: string, maxBytes = 100_000_000, maxEntries = 64) {
    this.directory = directory; this.maxBytes = maxBytes; this.maxEntries = maxEntries;
  }

  async get(key: string, size: number): Promise<Uint8Array | null> {
    if (!/^[a-f0-9]{64}$/.test(key) || size <= 0 || size > maxImageBytes) return null;
    const path = join(this.directory, `${key}.bin`);
    try {
      if ((await stat(path)).size !== size) return null;
      const bytes = await readFile(path);
      if (bytes.byteLength !== size) return null;
      const now = new Date();
      await utimes(path, now, now).catch(() => {});
      return bytes;
    } catch { return null; }
  }

  async put(key: string, bytes: Uint8Array): Promise<boolean> {
    if (!/^[a-f0-9]{64}$/.test(key) || bytes.byteLength === 0 || bytes.byteLength > Math.min(maxImageBytes, this.maxBytes)) return false;
    let stored = false;
    this.writes = this.writes.catch(() => {}).then(async () => {
      const temporary = join(this.directory, `${key}.${randomUUID()}.tmp`);
      try {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
        await rename(temporary, join(this.directory, `${key}.bin`));
        await this.trim();
        stored = true;
      } catch { /* A full or read-only cache must not break a successful upload/read. */ }
      finally { await unlink(temporary).catch(() => {}); }
    });
    await this.writes;
    return stored;
  }

  async getOrLoad(key: string, size: number, load: () => Promise<Uint8Array>): Promise<Uint8Array> {
    const cached = await this.get(key, size);
    if (cached) return cached;
    const pending = this.pending.get(key);
    if (pending) return pending;
    const request = (async () => {
      const bytes = await load();
      if (bytes.byteLength !== size || size > maxImageBytes) throw new MediaStorageError("read");
      await this.put(key, bytes);
      return bytes;
    })();
    this.pending.set(key, request);
    try { return await request; }
    finally { this.pending.delete(key); }
  }

  private async trim() {
    const entries = await readdir(this.directory, { withFileTypes: true });
    const files = (await Promise.all(entries.filter(entry => entry.isFile() && /^[a-f0-9]{64}\.bin$/.test(entry.name)).map(async entry => {
      const path = join(this.directory, entry.name);
      try { const info = await stat(path); return { path, size: info.size, at: info.mtimeMs }; } catch { return null; }
    }))).filter(file => file !== null).sort((a, b) => a.at - b.at);
    let bytes = files.reduce((total, file) => total + file.size, 0);
    let count = files.length;
    for (const file of files) {
      if (bytes <= this.maxBytes && count <= this.maxEntries) break;
      try { await unlink(file.path); bytes -= file.size; count--; } catch {}
    }
  }
}

/** Bound buffering and reject interrupted or incomplete upstream image responses. */
export async function readImageBody(response: Response, expectedSize: number): Promise<Uint8Array> {
  if (!response.body || expectedSize <= 0 || expectedSize > maxImageBytes) throw new MediaStorageError("read");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > expectedSize) throw new MediaStorageError("read");
      chunks.push(value);
    }
    if (size !== expectedSize) throw new MediaStorageError("read");
    return Buffer.concat(chunks, size);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error instanceof MediaStorageError ? error : new MediaStorageError("read", undefined, error);
  } finally { reader.releaseLock(); }
}

export function imageResponse(bytes: Uint8Array, mimeType: string, range: string | null, head = false): Response {
  const headers = new Headers({ "Content-Type": mimeType, "Cache-Control": "private, no-store", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff" });
  let start = 0; let end = bytes.byteLength - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { ...Object.fromEntries(headers), "Content-Range": `bytes */${bytes.byteLength}` } });
    start = match[1] ? Number(match[1]) : Math.max(0, bytes.byteLength - Number(match[2]));
    end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end) return new Response(null, { status: 416, headers: { ...Object.fromEntries(headers), "Content-Range": `bytes */${bytes.byteLength}` } });
    headers.set("Content-Range", `bytes ${start}-${end}/${bytes.byteLength}`);
  }
  headers.set("Content-Length", String(end - start + 1));
  return new Response(head ? null : new Uint8Array(bytes.subarray(start, end + 1)), { status: range ? 206 : 200, headers });
}

const cache = globalThis as typeof globalThis & { swImageFileCache?: ImageFileCache };
export const imageFileCache = cache.swImageFileCache ??= new ImageFileCache(process.env.MEDIA_IMAGE_CACHE_DIR || join(tmpdir(), "bucharena-sw-image-cache"));
