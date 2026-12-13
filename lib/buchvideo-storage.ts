import fs from "node:fs/promises";
import path from "node:path";
import {
  davDelete,
  davGet,
  davPut,
  isWebdavEnabled,
} from "@/lib/bucharena-webdav";

export const BUCHVIDEO_STORAGE_PREFIX = "buchvideo-v6/";

const LOCAL_STORAGE_ROOT = path.join(
  process.cwd(),
  "data",
  "buchvideo-storage",
);

export function isSafeBuchvideoKey(key: string): boolean {
  if (!key || typeof key !== "string") return false;
  if (!key.startsWith(BUCHVIDEO_STORAGE_PREFIX)) return false;
  if (key.includes("..") || key.includes("\\") || key.includes("\0")) {
    return false;
  }
  const relative = key.slice(BUCHVIDEO_STORAGE_PREFIX.length);
  return relative.length > 0 && !relative.startsWith("/");
}

function resolveLocalPath(key: string): string {
  if (!isSafeBuchvideoKey(key)) {
    throw new Error(`Ungültiger Buchvideo-Speicherschlüssel: ${key}`);
  }
  const relative = key.slice(BUCHVIDEO_STORAGE_PREFIX.length);
  const fullPath = path.resolve(LOCAL_STORAGE_ROOT, relative);
  if (!fullPath.startsWith(path.resolve(LOCAL_STORAGE_ROOT) + path.sep)) {
    throw new Error(`Pfadüberschreitung verhindert: ${key}`);
  }
  return fullPath;
}

export async function putBuchvideoAsset(
  key: string,
  bytes: Uint8Array | Buffer,
  contentType: string,
): Promise<string> {
  if (!isSafeBuchvideoKey(key)) {
    throw new Error(`Ungültiger Buchvideo-Speicherschlüssel: ${key}`);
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

export async function getBuchvideoAsset(key: string): Promise<Uint8Array | null> {
  if (!isSafeBuchvideoKey(key)) {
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

export async function deleteBuchvideoAsset(key: string): Promise<void> {
  if (!isSafeBuchvideoKey(key)) return;
  if (isWebdavEnabled()) {
    await davDelete(key).catch((err) => {
      console.warn("[buchvideo-storage] WebDAV delete error:", key, err);
    });
    return;
  }

  const localPath = resolveLocalPath(key);
  await fs.unlink(localPath).catch(() => {});
}
