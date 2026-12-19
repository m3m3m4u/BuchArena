import "server-only";
import { MediaStorageError } from "./domain/media-storage";

// Never log request bodies, upstream errors, credentials, connection strings or answers.
export function logFailure(area: string, error: unknown): string {
  const id = crypto.randomUUID();
  console.error(
    JSON.stringify({
      event: "operation_failed",
      id,
      area,
      type: error instanceof Error ? error.name : "Unknown",
      ...(error instanceof MediaStorageError
        ? { operation: error.operation, upstreamStatus: error.upstreamStatus, networkCode: error.networkCode }
        : {}),
      at: new Date().toISOString(),
    }),
  );
  return id;
}
