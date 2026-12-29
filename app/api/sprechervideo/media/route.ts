import { NextResponse } from "next/server";
import { getServerAccount } from "@/lib/server-auth";
import {
  canManageSprechervideo,
  getSprechervideoSpeaker,
} from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  parseSprechervideoObjectId,
} from "@/lib/sprechervideo-db";
import {
  getSprechervideoAsset,
  isSafeSprechervideoKey,
  SPRECHERVIDEO_STORAGE_PREFIX,
} from "@/lib/sprechervideo-storage";

export const runtime = "nodejs";

function detectContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".aac")) return "audio/aac";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}

/** GET /api/sprechervideo/media?key=...&download=1&name=... */
export async function GET(request: Request) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get("key") || "";
    const download = searchParams.get("download") === "1";
    const downloadName =
      searchParams.get("name")?.trim() || key.split("/").pop() || "datei";

    if (!isSafeSprechervideoKey(key)) {
      return NextResponse.json(
        { success: false, error: "Ungültiger Dateipfad" },
        { status: 400 },
      );
    }

    const id = parseSprechervideoObjectId(
      key.slice(SPRECHERVIDEO_STORAGE_PREFIX.length).split("/", 1)[0],
    );
    const project = id
      ? await (await getSprechervideoProjectsCollection()).findOne({ _id: id })
      : null;
    const isAudio = project?.slideAudios?.some(
      (item) => item?.storageKey === key,
    );
    const isVideo = project?.renderedVideos?.some(
      (item) => item.status === "ready" && item.storageKey === key,
    );
    const canRead =
      project &&
      (canManageSprechervideo(account, project) ||
        (isAudio &&
          project.speakerUsername === account.username &&
          Boolean(await getSprechervideoSpeaker())));
    const bytes =
      canRead && (isAudio || isVideo) ? await getSprechervideoAsset(key) : null;
    if (!bytes) {
      return NextResponse.json(
        { success: false, error: "Datei nicht gefunden" },
        { status: 404 },
      );
    }

    const totalSize = bytes.byteLength;
    const contentType = detectContentType(key);
    const disposition = download
      ? `attachment; filename="${encodeURIComponent(downloadName)}"`
      : "inline";

    const rangeHeader = request.headers.get("range");
    if (rangeHeader && !download) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = Number.parseInt(match[1], 10);
        const requestedEnd = match[2]
          ? Number.parseInt(match[2], 10)
          : undefined;
        const end = Math.min(requestedEnd ?? totalSize - 1, totalSize - 1);
        if (start >= 0 && start <= end && start < totalSize) {
          const slice = bytes.slice(start, end + 1);
          return new Response(slice, {
            status: 206,
            headers: {
              "Content-Type": contentType,
              "Content-Length": String(slice.byteLength),
              "Content-Range": `bytes ${start}-${end}/${totalSize}`,
              "Accept-Ranges": "bytes",
              "Cache-Control": "private, no-store",
              "Content-Disposition": disposition,
            },
          });
        }
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalSize}` },
        });
      }
    }

    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(totalSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Content-Disposition": disposition,
      },
    });
  } catch (err) {
    console.error("[sprechervideo/media GET]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Laden der Datei." },
      { status: 500 },
    );
  }
}
