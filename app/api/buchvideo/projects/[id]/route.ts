import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { deleteBuchvideoAsset } from "@/lib/buchvideo-storage";
import {
  sanitizeSlideData,
  sanitizeSpeakerTexts,
  validateProjectForSpeakerRelease,
} from "@/lib/buchvideo-validation";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/buchvideo/projects/[id] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      project: serializeBuchvideoProject(doc),
    });
  } catch (err) {
    console.error("[buchvideo/projects/[id] GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** PATCH /api/buchvideo/projects/[id] */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const nextSlides = body.slides
      ? sanitizeSlideData(body.slides, doc.slides)
      : doc.slides;
    const nextTexts = body.speakerTexts
      ? sanitizeSpeakerTexts(body.speakerTexts, doc.speakerTexts)
      : doc.speakerTexts;

    let nextStatus = doc.status;
    if (body.submit === true && doc.status === "draft") {
      nextStatus = "open_for_speaker";
    } else if (typeof body.status === "string") {
      const allowedStatuses = new Set([
        "draft",
        "open_for_speaker",
        "speaker_claimed",
        "audio_ready",
        "rendered",
        "published",
      ]);
      if (allowedStatuses.has(body.status)) {
        nextStatus = body.status;
      }
    }

    if (nextStatus === "open_for_speaker") {
      const errMsg = validateProjectForSpeakerRelease(nextSlides, nextTexts);
      if (errMsg) {
        return NextResponse.json(
          { success: false, error: errMsg },
          { status: 400 },
        );
      }
    }

    const update: Record<string, unknown> = {
      slides: nextSlides,
      speakerTexts: nextTexts,
      status: nextStatus,
      updatedAt: new Date(),
    };

    if (typeof body.authorInstagram === "string") {
      update.authorInstagram = body.authorInstagram.trim().slice(0, 120) || undefined;
    }
    if (typeof body.notes === "string") {
      update.notes = body.notes.trim().slice(0, 2000) || undefined;
    }

    await col.updateOne({ _id: oid }, { $set: update });
    const updated = await col.findOne({ _id: oid });

    return NextResponse.json({
      success: true,
      project: updated ? serializeBuchvideoProject(updated) : null,
    });
  } catch (err) {
    console.error("[buchvideo/projects/[id] PATCH]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** DELETE /api/buchvideo/projects/[id] */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    // Clean up stored audio and video assets
    const keysToDelete: string[] = [];
    for (const audio of doc.slideAudios || []) {
      if (audio?.storageKey) keysToDelete.push(audio.storageKey);
    }
    for (const vid of doc.renderedVideos || []) {
      if (vid?.storageKey) keysToDelete.push(vid.storageKey);
    }
    await Promise.all(keysToDelete.map((k) => deleteBuchvideoAsset(k)));

    await col.deleteOne({ _id: oid });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[buchvideo/projects/[id] DELETE]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
