import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getBucharenaReelVorlagenCollection, toObjectId } from "@/lib/bucharena-db";
import { enqueueAndRenderReelVorlage } from "@/lib/reel-video-worker";
import { checkRateLimit } from "@/lib/rate-limit";
import { getServerAccount } from "@/lib/server-auth";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * POST /api/bucharena/reel-vorlagen/[id]/render
 * Triggers MP4 rendering for the author's reel and returns the updated vorlage.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const account = await getServerAccount();
    if (!account?.username) {
      return NextResponse.json(
        { success: false, error: "Nicht eingeloggt" },
        { status: 401 },
      );
    }
    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: "Ungültige ID" },
        { status: 400 },
      );
    }

    const isAdmin = account.role === "ADMIN" || account.role === "SUPERADMIN";
    const allowed = checkRateLimit(
      `reel-render:${account.username}`,
      isAdmin ? 30 : 10,
      60_000,
    );
    if (!allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Zu viele Render-Anfragen. Bitte warte kurz und versuche es erneut.",
        },
        { status: 429 },
      );
    }

    const col = await getBucharenaReelVorlagenCollection();
    const query = isAdmin
      ? { _id: toObjectId(id) }
      : { _id: toObjectId(id), username: account.username };
    const vorlage = await col.findOne(query);
    if (!vorlage) {
      return NextResponse.json(
        { success: false, error: "Reel-Vorlage nicht gefunden" },
        { status: 404 },
      );
    }

    if (!vorlage.buchtitel?.trim()) {
      return NextResponse.json(
        { success: false, error: "Bitte gib zuerst einen Buchtitel an." },
        { status: 400 },
      );
    }
    if (!vorlage.autorName?.trim()) {
      return NextResponse.json(
        { success: false, error: "Bitte gib zuerst den Autorennamen an." },
        { status: 400 },
      );
    }

    const updated = await enqueueAndRenderReelVorlage(id, { waitMs: 25_000 });
    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Vorlage nicht gefunden" },
        { status: 404 },
      );
    }

    const rv = updated.renderedVideo;
    return NextResponse.json({
      success: true,
      submissionId: updated.submissionId ?? null,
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
        : undefined,
    });
  } catch (error) {
    console.error("[reel-vorlagen/render POST]", error);
    return NextResponse.json(
      { success: false, error: "Fehler beim Generieren des Videos." },
      { status: 500 },
    );
  }
}
