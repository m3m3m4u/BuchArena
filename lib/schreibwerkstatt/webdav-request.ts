import { MediaStorageError } from "./domain/media-storage";

const transientCodes = new Set([
  "ETIMEDOUT",
  "ECONNRESET",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

/** Retry a failed read once. Never replay uploads or other writes. */
export async function fetchStorage(url: URL, options: RequestInit, send: typeof fetch = fetch): Promise<Response> {
  const canRetry = ["GET", "HEAD"].includes((options.method ?? "GET").toUpperCase()) && !options.body;
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(url, options);
    } catch (error) {
      const code = new MediaStorageError("connect", undefined, error).networkCode;
      if (!canRetry || attempt >= 1 || options.signal?.aborted || !code || !transientCodes.has(code)) throw error;
    }
  }
}
