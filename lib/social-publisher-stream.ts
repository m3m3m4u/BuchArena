import { Readable } from "node:stream";
import { getWebdavClient } from "./webdav-storage";

export async function openPublisherStream(path: string, signal: AbortSignal, range?: string) {
  // createReadStream pipes into a PassThrough without cancelling the upstream
  // GET when the browser stops playback. Keep control of the actual request.
  const controller = new AbortController();
  const response = await getWebdavClient().customRequest(path, {
    method: "GET",
    headers: range ? { Range: range } : {},
    signal: AbortSignal.any([signal, controller.signal]),
  });
  const body = response.body;
  if (!(body instanceof Readable) || (range ? response.status !== 206 : response.status !== 200)) {
    controller.abort();
    throw new Error("Ungültige WebDAV-Antwort für die Medienvorschau.");
  }
  body.once("close", () => {
    if (!body.readableEnded) controller.abort();
  });
  return Readable.toWeb(body, { strategy: { highWaterMark: 1 } }) as ReadableStream<Uint8Array>;
}
