import { uploadTypes } from "./media-upload";

const allowedKeyExtensions = Array.from(
  new Set(Object.values(uploadTypes).map((entry) => entry.extension)),
).join("|");
const swStorageKeyPattern = new RegExp(
  `^(?:videos|images|documents)/(?:[a-f0-9-]{36}/(?:[a-f0-9-]{36}\\.(?:${allowedKeyExtensions}))?)?$`,
);

export function isValidSwStorageKey(key: string): boolean {
  return key === "" || swStorageKeyPattern.test(key);
}

export const mediaStorageUnavailable = "Der Dateispeicher ist gerade nicht erreichbar. Bitte versuche das Hochladen später erneut. Dein bisheriger Inhalt bleibt erhalten.";
export const mediaQuotaMessages = {
  storage: "Dein Speicherplatz ist ausgeschöpft oder für laufende Uploads reserviert. Bitte verwende vorhandene Dateien oder kontaktiere den Betreiber.",
  parallel: "Es laufen bereits zu viele Uploads. Bitte warte, bis ein Upload abgeschlossen ist.",
};
export class MediaQuotaError extends Error {
  readonly kind: "storage" | "parallel";
  constructor(kind: MediaQuotaError["kind"]) { super("MEDIA_UPLOAD_LIMIT"); this.kind = kind; }
}

const networkCodes = new Set(["ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"]);

/** Contains only safe diagnostic fields, never upstream responses or credentials. */
export class MediaStorageError extends Error {
  readonly operation: "connect" | "directory" | "upload" | "read";
  readonly upstreamStatus?: number;
  readonly networkCode?: string;

  constructor(operation: MediaStorageError["operation"], status?: number, failure?: unknown) {
    super("MEDIA_STORAGE_UNAVAILABLE");
    this.name = "MediaStorageError";
    this.operation = operation;
    this.upstreamStatus = status;
    const cause = failure instanceof Error ? failure.cause : undefined;
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    this.networkCode = typeof code === "string" && networkCodes.has(code) ? code : undefined;
  }
}

export function mediaUploadFailure(status: number, payload: unknown, fallback: string): Error {
  const value = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const message = status === 503 && value.code === "MEDIA_STORAGE_UNAVAILABLE" ? mediaStorageUnavailable : value.code === "MEDIA_STORAGE_LIMIT" ? mediaQuotaMessages.storage : value.code === "MEDIA_UPLOAD_LIMIT" ? mediaQuotaMessages.parallel : fallback;
  const reference = typeof value.requestId === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.requestId) ? ` Fehlerkennung: ${value.requestId}` : "";
  return new Error(message + reference);
}
