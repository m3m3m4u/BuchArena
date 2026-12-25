import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { BUCHVIDEO_TEXT_LIMITS as limits, BUCHVIDEO_SPOKEN_SLIDES, BUCHVIDEO_SPEAKER_TEXT_LIMITS, canEditBuchvideoInStudio, hasReviewableBuchvideo } from "@/lib/buchvideo-types";
import { deleteBuchvideoAsset } from "@/lib/buchvideo-storage";
import {
  findOverlongSlide,
  findOverlongSpeakerText,
  BUCHVIDEO_SLIDE_TEXT_LIMIT,
  getChangedBuchvideoSlides,
  getSlideTextLengths,
  sanitizeSlideData,
  sanitizeSpeakerTexts,
  slideTextLimitMessage,
  speakerTextLimitMessage,
  validateProjectForSpeakerRelease,
} from "@/lib/buchvideo-validation";
import { canManageBuchvideo, isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getServerAccount } from "@/lib/server-auth";
import { addBuchvideoSpeakerContact } from "@/lib/buchvideo-speaker-contact";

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
      project: await addBuchvideoSpeakerContact(serializeBuchvideoProject(doc)),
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: "Ungültige Projektdaten." }, { status: 400 });
    }
    const unchanged = { _id: oid, status: doc.status, updatedAt: doc.updatedAt };
    if (body.editContent === true) {
      if (!isBuchvideoAdmin(account)) {
        return NextResponse.json({ success: false, error: "Nur das BuchArena-Team kann im Studio bearbeiten." }, { status: 403 });
      }
      if (!canEditBuchvideoInStudio(doc.status)) {
        return NextResponse.json({ success: false, error: "Dieses Projekt wird gerade exportiert oder ist bereits veröffentlicht." }, { status: 409 });
      }
      const conflict = () => NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });
      if (body.updatedAt !== doc.updatedAt.toISOString()) return conflict();

      const slides = sanitizeSlideData(body.slides, doc.slides);
      const speakerTexts = sanitizeSpeakerTexts(body.speakerTexts, doc.speakerTexts);
      const changedSlides = getChangedBuchvideoSlides(doc.slides, slides);
      const previousLengths = getSlideTextLengths(doc.slides);
      const lengths = getSlideTextLengths(slides);
      const overlong = changedSlides.find((slide) => lengths[slide] > Math.max(BUCHVIDEO_SLIDE_TEXT_LIMIT, previousLengths[slide]));
      const overlongSpeaker = BUCHVIDEO_SPOKEN_SLIDES.find((slide) =>
        speakerTexts[slide - 1].length > Math.max(BUCHVIDEO_SPEAKER_TEXT_LIMITS[slide], doc.speakerTexts?.[slide - 1]?.length ?? 0),
      );
      const error = overlong ? slideTextLimitMessage(overlong)
        : overlongSpeaker ? speakerTextLimitMessage(overlongSpeaker)
        : doc.status !== "draft" && !slides.buchtitel.trim() ? "Bitte gib einen Buchtitel auf Folie 1 an."
        : doc.status !== "draft" && !slides.autorName.trim() ? "Bitte gib den Autor auf Folie 1 an."
        : null;
      if (error) return NextResponse.json({ success: false, error }, { status: 400 });
      const clearedText = doc.status !== "draft" && BUCHVIDEO_SPOKEN_SLIDES.find((slide) =>
        doc.speakerTexts?.[slide - 1]?.trim() && !speakerTexts[slide - 1],
      );
      if (clearedText) {
        return NextResponse.json({ success: false, error: `Bitte fülle den Sprechertext für Folie ${clearedText} aus.` }, { status: 400 });
      }

      const affected = (doc.renderedVideos ?? []).filter((video) => video.status === "ready" && video.slides.some((slide) => changedSlides.includes(slide)));
      const revokeRelease = affected.length > 0 && Boolean(doc.arenaReleasedAt);
      const updated = await col.findOneAndUpdate(unchanged, {
        $set: {
          slides, speakerTexts,
          ...(affected.length > 0 && {
            renderedVideos: doc.renderedVideos.map((video) => affected.includes(video) ? { ...video, status: "outdated" as const } : video),
          }),
          updatedAt: new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1)),
        },
        ...(revokeRelease && { $unset: { arenaReleasedAt: "", republishAfterRender: "" } }),
      }, { returnDocument: "after" });
      if (!updated) return conflict();
      return NextResponse.json({ success: true, project: await addBuchvideoSpeakerContact(serializeBuchvideoProject(updated)) });
    }
    if (body.releaseForBuchArena === true) {
      if (doc.ownerUsername !== account.username) {
        return NextResponse.json({ success: false, error: "Nur der Projekteigentümer kann die Videos freigeben." }, { status: 403 });
      }
      if (doc.arenaReleasedAt) return NextResponse.json({ success: true, project: await addBuchvideoSpeakerContact(serializeBuchvideoProject(doc)) });
      if (!hasReviewableBuchvideo(doc)) {
        return NextResponse.json({ success: false, error: "Für die Freigabe muss mindestens ein fertiges Video vorliegen. Warte gegebenenfalls, bis der Export abgeschlossen ist." }, { status: 409 });
      }
      const now = new Date();
      const released = await col.findOneAndUpdate(unchanged, { $set: { arenaReleasedAt: now, updatedAt: now } }, { returnDocument: "after" });
      if (!released) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });
      return NextResponse.json({ success: true, project: await addBuchvideoSpeakerContact(serializeBuchvideoProject(released)) });
    }

    if (typeof body.status === "string") {
      if (!isBuchvideoAdmin(account)) return NextResponse.json({ success: false, error: "Nur das BuchArena-Team kann den Veröffentlichungsstatus ändern." }, { status: 403 });
      if (body.status !== "published" || !doc.arenaReleasedAt || !hasReviewableBuchvideo(doc)) {
        return NextResponse.json({ success: false, error: "Das Projekt muss fertig und für BuchArena freigegeben sein." }, { status: 409 });
      }
      const published = await col.findOneAndUpdate(unchanged, { $set: { status: "published", updatedAt: new Date() } }, { returnDocument: "after" });
      if (!published) return NextResponse.json({ success: false, error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu." }, { status: 409 });
      return NextResponse.json({ success: true, project: await addBuchvideoSpeakerContact(serializeBuchvideoProject(published)) });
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
