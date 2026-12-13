import { NextResponse } from "next/server";
import { getBuchvideoAsset, isSafeBuchvideoKey } from "@/lib/buchvideo-storage";
import { requireAdmin } from "@/lib/server-auth";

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

/** GET /api/buchvideo/media?key=...&download=1&name=... */
export async function GET(request: Request) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { searchParams } = new URL(request.url);
    const key = searchParams.get("key") || "";
    const download = searchParams.get("download") === "1";
    const downloadName =
      searchParams.get("name")?.trim() || key.split("/").pop() || "datei";

    if (!isSafeBuchvideoKey(key)) {
      return NextResponse.json(
        { success: false, error: "Ungültiger Dateipfad" },
        { status: 400 },
      );
    }

    const bytes = await getBuchvideoAsset(key);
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
        const end = Math.min(
          requestedEnd ?? totalSize - 1,
          totalSize - 1,
        );
        if (start >= 0 && start <= end && start < totalSize) {
          const slice = bytes.slice(start, end + 1);
          return new Response(slice, {
            status: 206,
            headers: {
              "Content-Type": contentType,
              "Content-Length": String(slice.byteLength),
              "Content-Range": `bytes ${start}-${end}/${totalSize}`,
              "Accept-Ranges": "bytes",
              "Cache-Control": "private, max-age=300",
              "Content-Disposition": disposition,
            },
          });
        }
      }
    }

    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(totalSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=300",
        "Content-Disposition": disposition,
      },
    });
  } catch (err) {
    console.error("[buchvideo/media GET]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Laden der Datei." },
      { status: 500 },
    );
  }
}
