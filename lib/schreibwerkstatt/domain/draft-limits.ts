// A saved draft and its published snapshot share one MongoDB document (16 MiB).
// Leave room for both copies, BSON overhead and publication metadata.
export const DRAFT_MAX_BYTES = 5_000_000;
export const DRAFT_REQUEST_MAX_BYTES = DRAFT_MAX_BYTES + 8192;
export function jsonBytes(value: unknown): number { return new TextEncoder().encode(JSON.stringify(value)).byteLength; }
