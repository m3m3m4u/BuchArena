import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getBucharenaReelVorlagenCollection, toObjectId } from "@/lib/bucharena-db";
import { buildReelVideoFileName } from "@/lib/reel-export-utils";
import { getReelVideoAsset } from "@/lib/reel-video-storage";
import { getServerAccount } from "@/lib/server-auth";

export const runtime = "nodejs";

/**
 * GET /api/bucharena/reel-vorlagen/[id]/video?download=1
 * Streams or downloads the rendered MP4 video for its owner or an Admin.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
      );
    }
    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 },
      );
    }

    const col = await getBucharenaReelVorlagenCollection();
    const isAdmin = account.role === "ADMIN" || account.role === "SUPERADMIN";
    const query = isAdmin
      ? { _id: toObjectId(id) }
      : { _id: toObjectId(id), username: account.username };
    const vorlage = await col.findOne(query);
    if (!vorlage) {
      return NextResponse.json(
        { success: false, error: "Reel nicht gefunden" },
        { status: 404 },
      );
    }

    const storageKey = vorlage.renderedVideo?.storageKey;
    if (!storageKey) {
      return NextResponse.json(
        { success: false, error: "Noch kein Video generiert." },
        { status: 404 },
      );
    }

    const bytes = await getReelVideoAsset(storageKey);
    if (!bytes) {
      return NextResponse.json(
        { success: false, error: "Videodatei nicht gefunden." },
        { status: 404 },
      );
    }

    const { searchParams } = new URL(request.url);
    const download = searchParams.get("download") === "1";
    const fileName =
      vorlage.renderedVideo?.fileName ||
      buildReelVideoFileName(vorlage.buchtitel, vorlage.autorName);
    const disposition = download
      ? `attachment; filename="${encodeURIComponent(fileName)}"`
      : "inline";

    const totalSize = bytes.byteLength;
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
              "Content-Type": "video/mp4",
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
        "Content-Type": "video/mp4",
        "Content-Length": String(totalSize),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "Content-Disposition": disposition,
      },
    });
  } catch (error) {
    console.error("[reel-vorlagen/video GET]", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Laden des Videos." },
      { status: 500 },
    );
  }
}
