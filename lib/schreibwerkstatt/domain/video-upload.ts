export const maxVideoBytes = 500_000_000;
export const videoMimeTypes = { "video/mp4": "mp4", "video/webm": "webm" } as const;
export type VideoMimeType = keyof typeof videoMimeTypes;

export function hasVideoSignature(bytes: Uint8Array, mimeType: VideoMimeType): boolean {
  if (bytes.length < 12) return false;
  return mimeType === "video/mp4"
    ? String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
    : bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}
