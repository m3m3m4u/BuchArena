import "server-only";
import { unstable_rethrow } from "next/navigation";
import { logFailure } from "./diagnostics";
import { currentSwUser } from "./auth";
import { siteOrigin } from "./domain/site-url";
import { getDictionary } from "./i18n/dictionary";
import { DraftError } from "./db/drafts";
import { LearningError } from "./db/learning";
import { AuthorDataError } from "./domain/author-report";
import { MediaStorageError, mediaStorageUnavailable, MediaQuotaError, mediaQuotaMessages } from "./domain/media-storage";
import { AdminError } from "./domain/admin";
import { MessageError } from "./domain/messages";
import { EvaluationError } from "./domain/course-evaluation";
import { AffiliateError } from "./domain/affiliates";
import { CreatorPayoutError } from "./domain/creator-payouts";
import { VoucherError } from "./domain/vouchers";
import { PaymentError } from "./domain/payments";

export class RequestError extends Error {
  constructor(public status: number) {
    super("REQUEST_FAILED");
  }
}

export async function requireUser(request: Request) {
  const user = await currentSwUser(request.headers);
  if (!user) throw new RequestError(401);
  return user;
}

export function requireOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) throw new RequestError(403);
  const allowed = new Set<string>();
  try {
    allowed.add(siteOrigin());
  } catch {
    // Fall back to request origin check below if env is misconfigured
  }
  try {
    const reqUrl = new URL(request.url);
    allowed.add(reqUrl.origin);
    if (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(reqUrl.hostname)) {
      const port = reqUrl.port ? `:${reqUrl.port}` : "";
      allowed.add(`http://localhost${port}`);
      allowed.add(`http://127.0.0.1${port}`);
    }
  } catch {
    // ignore malformed URL
  }
  if (!allowed.has(origin)) throw new RequestError(403);
}

export async function readBody(request: Request, maxBytes = 2_000_000): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new RequestError(415);
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new RequestError(413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400);
  }
}

export function apiError(error: unknown) {
  unstable_rethrow(error);
  if (
    error instanceof MessageError ||
    error instanceof EvaluationError ||
    error instanceof AffiliateError ||
    error instanceof CreatorPayoutError ||
    error instanceof VoucherError
  ) {
    return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
  if (error instanceof MediaQuotaError) {
    return Response.json(
      { error: mediaQuotaMessages[error.kind], code: error.kind === "storage" ? "MEDIA_STORAGE_LIMIT" : "MEDIA_UPLOAD_LIMIT" },
      { status: error.kind === "storage" ? 413 : 429, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error instanceof MediaStorageError) {
    return Response.json(
      { error: mediaStorageUnavailable, code: "MEDIA_STORAGE_UNAVAILABLE", requestId: logFailure("media-storage", error) },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const status =
    error instanceof RequestError ||
    error instanceof DraftError ||
    error instanceof LearningError ||
    error instanceof AuthorDataError ||
    error instanceof AdminError ||
    error instanceof PaymentError
      ? error.status
      : 503;
  const requestId = status === 503 ? logFailure("schreibwerkstatt-api", error) : undefined;
  const labels = getDictionary().account;
  const message =
    status === 401
      ? labels.signInRequired
      : status === 403
        ? labels.forbidden
        : status === 404
          ? labels.notFound
          : status === 409
            ? labels.conflict
            : status === 413
              ? labels.tooLarge
              : status === 400 || status === 415
                ? labels.invalidDraft
                : labels.unavailable;
  return Response.json(
    { error: message, ...(requestId ? { requestId } : {}) },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
