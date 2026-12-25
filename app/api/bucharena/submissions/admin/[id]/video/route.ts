import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getBucharenaReelVorlagenCollection,
  getBucharenaSubmissionsCollection,
} from "@/lib/bucharena-db";
import { requireAdmin } from "@/lib/server-auth";
import { buildReelVideoFileName } from "@/lib/reel-export-utils";
import { getReelVideoAsset } from "@/lib/reel-video-storage";
import { enqueueAndRenderReelVorlage } from "@/lib/reel-video-worker";

export const runtime = "nodejs";
export const maxDuration = 120;

async function findReelContext(id: string) {
  if (!ObjectId.isValid(id)) return null;
  const oid = new ObjectId(id);

  const subCol = await getBucharenaSubmissionsCollection();
  const submission = await subCol.findOne({ _id: oid });
  const vorlagenCol = await getBucharenaReelVorlagenCollection();

  if (submission) {
    const vorlage =
      (await vorlagenCol.findOne({ submissionId: id })) ??
      (submission.vorlageId && ObjectId.isValid(submission.vorlageId)
        ? await vorlagenCol.findOne({ _id: new ObjectId(submission.vorlageId) })
        : null);
    return { submission, vorlage };
  }

  // Also support unsubmitted generated vorlagen passed by vorlage _id
  const vorlage = await vorlagenCol.findOne({ _id: oid });
  if (vorlage) {
    return { submission: null, vorlage };
  }
  return null;
}

/**
 * POST /api/bucharena/submissions/admin/[id]/video
 * Admin triggers (re-)rendering of the Reel MP4 video from its vorlage.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const { id } = await params;
    const ctx = await findReelContext(id);
    if (!ctx) {
      return NextResponse.json({ success: false, error: "Eintrag nicht gefunden" }, { status: 404 });
    }
    if (!ctx.vorlage?._id) {
      return NextResponse.json(
        { success: false, error: "Keine zugehörige Reel-Vorlage zum Rendern gefunden." },
        { status: 404 },
      );
    }

    const updated = await enqueueAndRenderReelVorlage(ctx.vorlage._id, {
      waitMs: 45_000,
    });
    const rv = updated?.renderedVideo;

    return NextResponse.json({
      success: true,
      renderedVideo: rv
        ? {
            status: rv.status,
            storageKey: rv.storageKey,
            fileName: rv.fileName,
            sizeBytes: rv.sizeBytes,
            durationSec: rv.durationSec,
            musikTrackId: rv.musikTrackId ?? null,
            contentHash: rv.contentHash,
            error: rv.error,
            renderedAt:
              rv.renderedAt instanceof Date
                ? rv.renderedAt.toISOString()
                : rv.renderedAt
                  ? String(rv.renderedAt)
                  : undefined,
          }
        : null,
    });
  } catch (error) {
    console.error("[admin/submissions/video POST]", error);
    return NextResponse.json({ success: false, error: "Fehler beim Rendern des Videos." }, { status: 500 });
  }
}

/**
 * GET /api/bucharena/submissions/admin/[id]/video?download=1
 * Streams or downloads the Reel MP4. If missing and a vorlage exists, renders it on-demand.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireAdmin();
    if (!admin) {
      return NextResponse.json({ success: false, error: "Keine Berechtigung" }, { status: 403 });
    }

    const { id } = await params;
    const ctx = await findReelContext(id);
    if (!ctx) {
      return NextResponse.json({ success: false, error: "Eintrag nicht gefunden" }, { status: 404 });
    }

    let storageKey =
      ctx.vorlage?.renderedVideo?.storageKey || ctx.submission?.videoStorageKey;
    let fileName =
      ctx.vorlage?.renderedVideo?.fileName ||
      ctx.submission?.videoFileName ||
      buildReelVideoFileName(
        ctx.submission?.bookTitle || ctx.vorlage?.buchtitel,
        ctx.submission?.author || ctx.vorlage?.autorName,
      );

    // On-demand render for legacy PPTX-only reels or missing MP4
    if ((!storageKey || !(await getReelVideoAsset(storageKey))) && ctx.vorlage?._id) {
      const updated = await enqueueAndRenderReelVorlage(ctx.vorlage._id, {
        waitMs: 55_000,
      });
      storageKey = updated?.renderedVideo?.storageKey;
      if (updated?.renderedVideo?.fileName) {
        fileName = updated.renderedVideo.fileName;
      }
    }

    if (!storageKey) {
      return NextResponse.json(
        { success: false, error: "Kein Video vorhanden und keine Vorlage zum Rendern gefunden." },
        { status: 404 },
      );
    }

    const bytes = await getReelVideoAsset(storageKey);
    if (!bytes) {
      return NextResponse.json({ success: false, error: "Videodatei nicht gefunden." }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const download = searchParams.get("download") === "1";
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
    console.error("[admin/submissions/video GET]", error);
    return NextResponse.json({ success: false, error: "Interner Serverfehler" }, { status: 500 });
  }
}
