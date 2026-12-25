import fs from "node:fs/promises";
import path from "node:path";
import {
  davDelete,
  davGet,
  davPut,
  isWebdavEnabled,
} from "@/lib/bucharena-webdav";

export const REEL_VIDEO_STORAGE_PREFIX = "reel-video-v1/";

const LOCAL_STORAGE_ROOT = path.join(
  process.cwd(),
  "data",
  "reel-video-storage",
);

export function isSafeReelVideoKey(key: string): boolean {
  if (!key || typeof key !== "string") return false;
  if (!key.startsWith(REEL_VIDEO_STORAGE_PREFIX)) return false;
  if (key.includes("..") || key.includes("\\") || key.includes("\0")) {
    return false;
  }
  const relative = key.slice(REEL_VIDEO_STORAGE_PREFIX.length);
  return relative.length > 0 && !relative.startsWith("/");
}

function resolveLocalPath(key: string): string {
  if (!isSafeReelVideoKey(key)) {
    throw new Error(`Ungültiger Reel-Video-Speicherschlüssel: ${key}`);
  }
  const relative = key.slice(REEL_VIDEO_STORAGE_PREFIX.length);
  const fullPath = path.resolve(LOCAL_STORAGE_ROOT, relative);
  if (!fullPath.startsWith(path.resolve(LOCAL_STORAGE_ROOT) + path.sep)) {
    throw new Error(`Pfadüberschreitung verhindert: ${key}`);
  }
  return fullPath;
}

export async function putReelVideoAsset(
  key: string,
  bytes: Uint8Array | Buffer,
  contentType = "video/mp4",
): Promise<string> {
  if (!isSafeReelVideoKey(key)) {
    throw new Error(`Ungültiger Reel-Video-Speicherschlüssel: ${key}`);
  }
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (isWebdavEnabled()) {
    await davPut(key, data, contentType);
    return key;
  }

  const localPath = resolveLocalPath(key);
  await fs.mkdir(path.dirname(localPath), { recursive: true });
  await fs.writeFile(localPath, data);
  return key;
}

export async function getReelVideoAsset(
  key: string,
): Promise<Uint8Array | null> {
  if (!isSafeReelVideoKey(key)) {
    return null;
  }
  if (isWebdavEnabled()) {
    return davGet(key);
  }

  const localPath = resolveLocalPath(key);
  try {
    const buf = await fs.readFile(localPath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }
}

export async function deleteReelVideoAsset(key: string): Promise<void> {
  if (!isSafeReelVideoKey(key)) return;
  if (isWebdavEnabled()) {
    await davDelete(key).catch((err) => {
      console.warn("[reel-video-storage] WebDAV delete error:", key, err);
    });
    return;
  }

  const localPath = resolveLocalPath(key);
  await fs.unlink(localPath).catch(() => {});
}
