import { hasVideoSignature, maxVideoBytes } from "./video-upload";

const maxDownloadBytes = 50_000_000;

export const uploadTypes = {
  "video/mp4": { extension: "mp4", kind: "video", directory: "videos", maxBytes: maxVideoBytes },
  "video/webm": { extension: "webm", kind: "video", directory: "videos", maxBytes: maxVideoBytes },
  "image/jpeg": { extension: "jpg", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/png": { extension: "png", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/webp": { extension: "webp", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "image/gif": { extension: "gif", kind: "image", directory: "images", maxBytes: 20_000_000 },
  "application/pdf": { extension: "pdf", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extension: "docx", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/msword": { extension: "doc", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.oasis.opendocument.text": { extension: "odt", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/rtf": { extension: "rtf", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "text/plain": { extension: "txt", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "text/markdown": { extension: "md", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { extension: "xlsx", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.ms-excel": { extension: "xls", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.oasis.opendocument.spreadsheet": { extension: "ods", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "text/csv": { extension: "csv", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { extension: "pptx", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/vnd.oasis.opendocument.presentation": { extension: "odp", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/epub+zip": { extension: "epub", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "application/zip": { extension: "zip", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "audio/mpeg": { extension: "mp3", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "audio/wav": { extension: "wav", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
  "audio/mp4": { extension: "m4a", kind: "download", directory: "documents", maxBytes: maxDownloadBytes },
} as const;
export type UploadMime = keyof typeof uploadTypes;

const mimeAliases: Readonly<Record<string, UploadMime>> = {
  "application/x-zip-compressed": "application/zip",
  "text/rtf": "application/rtf",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "text/x-markdown": "text/markdown",
};

const zipContainerMimes = new Set<UploadMime>([
  "application/zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.oasis.opendocument.presentation",
  "application/epub+zip",
]);

const extensionToMime: Readonly<Record<string, UploadMime>> = Object.fromEntries(
  (Object.entries(uploadTypes) as [UploadMime, (typeof uploadTypes)[UploadMime]][]).map(([mime, spec]) => [
    spec.extension,
    mime,
  ]),
);

const unsafeExtensions = new Set([
  "html", "htm", "xhtml", "svg", "svgz", "js", "mjs", "cjs", "ts", "tsx", "jsx",
  "exe", "msi", "bat", "cmd", "com", "scr", "ps1", "sh", "php", "py", "jar",
  "docm", "xlsm", "pptm", "dotm", "xltm", "potm",
]);

/** Resolve a safe supported MIME type from file name and browser-reported Content-Type. */
export function resolveUploadMime(fileName: string, reportedMime?: string): UploadMime | null {
  const baseMime = (reportedMime ?? "").split(";")[0].trim().toLowerCase();
  const normalizedMime = Object.hasOwn(mimeAliases, baseMime) ? mimeAliases[baseMime] : baseMime;
  const dot = fileName.lastIndexOf(".");
  const ext = dot >= 0 ? fileName.slice(dot + 1).trim().toLowerCase() : "";

  if (ext && unsafeExtensions.has(ext)) return null;

  const extMime = ext && Object.hasOwn(extensionToMime, ext) ? extensionToMime[ext] : null;
  if (ext === "csv" && normalizedMime === "application/vnd.ms-excel") return "text/csv";

  if (extMime) {
    if (
      !normalizedMime ||
      normalizedMime === "application/octet-stream" ||
      (normalizedMime === "application/zip" && zipContainerMimes.has(extMime)) ||
      (normalizedMime === "text/plain" && (ext === "md" || ext === "csv"))
    ) {
      return extMime;
    }
  }

  if (Object.hasOwn(uploadTypes, normalizedMime)) return normalizedMime as UploadMime;
  return null;
}

/** Build an HTML file input accept attribute including both MIME types and extensions. */
export function acceptAttributeForKind(kind?: "image" | "video" | "download"): string {
  const values: string[] = [];
  for (const [mime, spec] of Object.entries(uploadTypes)) {
    if (kind && spec.kind !== kind) continue;
    values.push(mime, `.${spec.extension}`);
  }
  return values.join(",");
}

/** Only PDFs and browser-native audio files may be rendered inline; everything else downloads as attachment. */
export function isInlineSafeDownload(mime: string): boolean {
  const normalized = mime.split(";")[0].trim().toLowerCase();
  return normalized === "application/pdf" || normalized === "audio/mpeg" || normalized === "audio/wav" || normalized === "audio/mp4";
}

function isPlainTextBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 1) return false;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x00) return false;
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0c && b !== 0x0d) return false;
  }
  return true;
}

export function hasMediaSignature(bytes: Uint8Array, mime: UploadMime): boolean {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));

  if (mime === "text/plain" || mime === "text/csv" || mime === "text/markdown") {
    return isPlainTextBytes(bytes);
  }
  if (zipContainerMimes.has(mime)) {
    return (
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
    );
  }
  if (mime === "application/msword" || mime === "application/vnd.ms-excel") {
    return (
      bytes.length >= 8 &&
      [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((value, index) => bytes[index] === value)
    );
  }
  if (mime === "application/rtf") {
    return bytes.length >= 5 && ascii(0, 5) === "{\\rtf";
  }
  if (mime === "audio/mp4") {
    return bytes.length >= 8 && ascii(4, 8) === "ftyp";
  }

  if (bytes.length < 12) return false;
  switch (mime) {
    case "video/mp4": case "video/webm": return hasVideoSignature(bytes, mime);
    case "image/png": return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    case "image/jpeg": return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    case "image/webp": return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/gif": return ["GIF87a", "GIF89a"].includes(ascii(0, 6));
    case "audio/mpeg": return ascii(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x18) !== 0x08 && (bytes[1] & 0x06) !== 0);
    case "audio/wav": return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
    case "application/pdf": return ascii(0, 5) === "%PDF-";
    default: return false;
  }
}
