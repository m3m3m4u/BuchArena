import { hasVideoSignature, maxVideoBytes } from "./video-upload";

export const uploadTypes = {
  "video/mp4": { extension: "mp4", kind: "video", directory: "videos", maxBytes: maxVideoBytes },
  "video/webm": { extension: "webm", kind: "video", directory: "videos", maxBytes: maxVideoBytes },
  "image/jpeg": { extension: "jpg", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/png": { extension: "png", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/webp": { extension: "webp", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/gif": { extension: "gif", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "audio/mpeg": { extension: "mp3", kind: "download", directory: "documents", maxBytes: 50_000_000 },
  "application/pdf": { extension: "pdf", kind: "download", directory: "documents", maxBytes: 50_000_000 },
} as const;
export type UploadMime = keyof typeof uploadTypes;

export function hasMediaSignature(bytes: Uint8Array, mime: UploadMime): boolean {
  if (bytes.length < 12) return false;
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  switch (mime) {
    case "video/mp4": case "video/webm": return hasVideoSignature(bytes, mime);
    case "image/png": return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    case "image/jpeg": return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    case "image/webp": return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/gif": return ["GIF87a", "GIF89a"].includes(ascii(0, 6));
    case "audio/mpeg": return ascii(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) !== 0);
    case "application/pdf": return ascii(0, 5) === "%PDF-";
  }
}

