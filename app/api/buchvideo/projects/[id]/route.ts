import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { BUCHVIDEO_TEXT_LIMITS as limits, hasReviewableBuchvideo } from "@/lib/buchvideo-types";
import { deleteBuchvideoAsset } from "@/lib/buchvideo-storage";
import {
  findOverlongSlide,
  findOverlongSpeakerText,
  sanitizeSlideData,
  sanitizeSpeakerTexts,
  slideTextLimitMessage,
  speakerTextLimitMessage,
  validateProjectForSpeakerRelease,
} from "@/lib/buchvideo-validation";
import { canManageBuchvideo, isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getServerAccount } from "@/lib/server-auth";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/buchvideo/projects/[id] */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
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
    if (!doc || !canManageBuchvideo(account, doc)) {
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
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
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
    if (!doc || !canManageBuchvideo(account, doc)) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const unchanged = { _id: oid, status: doc.status, updatedAt: doc.updatedAt };
    if (body.releaseForBuchArena === true) {
      if (doc.ownerUsername !== account.username) {
        return NextResponse.json({ success: false, error: "Nur der Projekteigentümer kann die Videos freigeben." }, { status: 403 });
      }
      if (doc.arenaReleasedAt) return NextResponse.json({ success: true, project: serializeBuchvideoProject(doc) });
      if (!hasReviewableBuchvideo(doc)) {
        return NextResponse.json({ success: false, error: "Für die Freigabe muss mindestens ein fertiges Video vorliegen. Warte gegebenenfalls, bis der Export abgeschlossen ist." }, { status: 409 });
      }
      const now = new Date();
      const released = await col.findOneAndUpdate(unchanged, { $set: { arenaReleasedAt: now, updatedAt: now } }, { returnDocument: "after" });
      if (!released) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });
      return NextResponse.json({ success: true, project: serializeBuchvideoProject(released) });
    }

    if (typeof body.status === "string") {
      if (!isBuchvideoAdmin(account)) return NextResponse.json({ success: false, error: "Nur das BuchArena-Team kann den Veröffentlichungsstatus ändern." }, { status: 403 });
      if (body.status !== "published" || !doc.arenaReleasedAt || !hasReviewableBuchvideo(doc)) {
        return NextResponse.json({ success: false, error: "Das Projekt muss fertig und für BuchArena freigegeben sein." }, { status: 409 });
      }
      const published = await col.findOneAndUpdate(unchanged, { $set: { status: "published", updatedAt: new Date() } }, { returnDocument: "after" });
      if (!published) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });
      return NextResponse.json({ success: true, project: serializeBuchvideoProject(published) });
    }

    if (doc.status !== "draft" && doc.status !== "open_for_speaker") {
      return NextResponse.json({ success: false, error: "Dieses Projekt ist bereits in Bearbeitung und kann nicht mehr geändert werden." }, { status: 409 });
    }
    const nextSlides = body.slides
      ? sanitizeSlideData(body.slides, doc.slides)
      : doc.slides;
    const nextTexts = body.speakerTexts
      ? sanitizeSpeakerTexts(body.speakerTexts, doc.speakerTexts)
      : doc.speakerTexts;

    const overlongSlide = body.slides && findOverlongSlide(nextSlides);
    if (overlongSlide) {
      return NextResponse.json(
        { success: false, error: slideTextLimitMessage(overlongSlide) },
        { status: 400 },
      );
    }

    const overlongSpeakerSlide = body.speakerTexts && findOverlongSpeakerText(nextTexts);
    if (overlongSpeakerSlide) {
      return NextResponse.json(
        { success: false, error: speakerTextLimitMessage(overlongSpeakerSlide) },
        { status: 400 },
      );
    }

    let nextStatus = doc.status;
    if (body.submit === true && doc.status === "draft") {
      nextStatus = "open_for_speaker";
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
      update.authorInstagram = body.authorInstagram.trim().slice(0, limits.authorInstagram) || undefined;
    }
    if (typeof body.notes === "string") {
      update.notes = body.notes.trim().slice(0, limits.notes) || undefined;
    }

    const updated = await col.findOneAndUpdate(unchanged, { $set: update }, { returnDocument: "after" });
    if (!updated) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });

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
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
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
    if (!doc || !canManageBuchvideo(account, doc)) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    if (doc.status !== "draft" && doc.status !== "open_for_speaker" && !isBuchvideoAdmin(account)) {
      return NextResponse.json({ success: false, error: "Das Projekt ist bereits in Bearbeitung und kann nicht gelöscht werden." }, { status: 409 });
    }
    if (doc.status === "audio_ready" || doc.status === "rendering") {
      return NextResponse.json({ success: false, error: "Das Video wird gerade erstellt." }, { status: 409 });
    }
    const deleted = await col.deleteOne({ _id: oid, status: doc.status, updatedAt: doc.updatedAt });
    if (!deleted.deletedCount) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });

    // Clean up stored audio and video assets
    const keysToDelete: string[] = [];
    for (const audio of doc.slideAudios || []) {
      if (audio?.storageKey) keysToDelete.push(audio.storageKey);
    }
    for (const vid of doc.renderedVideos || []) {
      if (vid?.storageKey) keysToDelete.push(vid.storageKey);
    }
    await Promise.all(keysToDelete.map((k) => deleteBuchvideoAsset(k)));

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[buchvideo/projects/[id] DELETE]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
