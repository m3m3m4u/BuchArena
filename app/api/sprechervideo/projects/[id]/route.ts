import { NextResponse } from "next/server";
import { loadBuchvideoSpeakerContacts } from "@/lib/buchvideo-speaker-contact";
import { getServerAccount } from "@/lib/server-auth";
import {
  canManageSprechervideo,
  isSprechervideoAdmin,
} from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  parseSprechervideoObjectId,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";
import { deleteSprechervideoAsset } from "@/lib/sprechervideo-storage";
import {
  canEditSprechervideoInStudio,
  hasReviewableSprechervideo,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_SPEAKER_TEXT_LIMITS,
  SPRECHERVIDEO_TEXT_LIMITS as limits,
  type SprechervideoProjectDTO,
} from "@/lib/sprechervideo-types";
import {
  findOverlongSprechervideoSlide,
  findOverlongSprechervideoSpeakerText,
  getChangedSprechervideoSlides,
  getSprechervideoSlideTextLengths,
  sanitizeSprechervideoSlideData,
  sanitizeSprechervideoSpeakerTexts,
  SPRECHERVIDEO_SLIDE_TEXT_LIMITS,
  sprechervideoSlideTextLimitMessage,
  sprechervideoSpeakerTextLimitMessage,
  validateSprechervideoForSpeakerRelease,
} from "@/lib/sprechervideo-validation";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function withSpeakerContact(
  project: SprechervideoProjectDTO,
): Promise<SprechervideoProjectDTO> {
  if (!project.speakerUsername) return project;
  const contacts = await loadBuchvideoSpeakerContacts([project.speakerUsername]);
  const speakerContact = contacts.get(project.speakerUsername);
  return speakerContact ? { ...project, speakerContact } : project;
}

/** GET /api/sprechervideo/projects/[id] */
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
    const oid = parseSprechervideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getSprechervideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc || !canManageSprechervideo(account, doc)) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      project: await withSpeakerContact(serializeSprechervideoProject(doc)),
    });
  } catch (err) {
    console.error("[sprechervideo/projects/[id] GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** PATCH /api/sprechervideo/projects/[id] */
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
    const oid = parseSprechervideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getSprechervideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc || !canManageSprechervideo(account, doc)) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projektdaten." },
        { status: 400 },
      );
    }

    const unchanged = { _id: oid, status: doc.status, updatedAt: doc.updatedAt };
    const conflict = () =>
      NextResponse.json(
        {
          success: false,
          error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu.",
        },
        { status: 409 },
      );

    if (body.editContent === true) {
      if (!isSprechervideoAdmin(account)) {
        return NextResponse.json(
          {
            success: false,
            error: "Nur das BuchArena-Team kann im Studio bearbeiten.",
          },
          { status: 403 },
        );
      }
      if (!canEditSprechervideoInStudio(doc.status)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Dieses Projekt wird gerade exportiert oder ist bereits veröffentlicht.",
          },
          { status: 409 },
        );
      }
      if (body.updatedAt && body.updatedAt !== doc.updatedAt.toISOString()) {
        return conflict();
      }

      const slides = sanitizeSprechervideoSlideData(body.slides, doc.slides);
      const speakerTexts = sanitizeSprechervideoSpeakerTexts(
        body.speakerTexts,
        doc.speakerTexts,
      );
      const changedSlides = getChangedSprechervideoSlides(doc.slides, slides);
      const prevLengths = getSprechervideoSlideTextLengths(doc.slides);
      const lengths = getSprechervideoSlideTextLengths(slides);
      const overlong = changedSlides.find(
        (slide) =>
          lengths[slide] >
          Math.max(SPRECHERVIDEO_SLIDE_TEXT_LIMITS[slide], prevLengths[slide]),
      );
      const overlongSpeaker = SPRECHERVIDEO_SPOKEN_SLIDES.find(
        (slide) =>
          speakerTexts[slide - 1].length >
          Math.max(
            SPRECHERVIDEO_SPEAKER_TEXT_LIMITS[slide],
            doc.speakerTexts?.[slide - 1]?.length ?? 0,
          ),
      );
      const error = overlong
        ? sprechervideoSlideTextLimitMessage(overlong)
        : overlongSpeaker
          ? sprechervideoSpeakerTextLimitMessage(overlongSpeaker)
          : doc.status !== "draft" && !slides.sprecherName.trim()
            ? "Bitte gib einen Sprechernamen auf Folie 1 an."
            : null;
      if (error) {
        return NextResponse.json({ success: false, error }, { status: 400 });
      }
      const clearedText =
        doc.status !== "draft" &&
        SPRECHERVIDEO_SPOKEN_SLIDES.find(
          (slide) => doc.speakerTexts?.[slide - 1]?.trim() && !speakerTexts[slide - 1],
        );
      if (clearedText) {
        return NextResponse.json(
          {
            success: false,
            error: `Bitte fülle den Sprechertext für Folie ${clearedText} aus.`,
          },
          { status: 400 },
        );
      }

      const affected = (doc.renderedVideos ?? []).filter(
        (video) =>
          video.status === "ready" &&
          video.slides.some((slide) => changedSlides.includes(slide)),
      );
      const revokeRelease = affected.length > 0 && Boolean(doc.arenaReleasedAt);
      const updated = await col.findOneAndUpdate(
        unchanged,
        {
          $set: {
            slides,
            speakerTexts,
            ...(affected.length > 0 && {
              renderedVideos: doc.renderedVideos.map((video) =>
                affected.includes(video)
                  ? { ...video, status: "outdated" as const }
                  : video,
              ),
            }),
            updatedAt: new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1)),
          },
          ...(revokeRelease && {
            $unset: { arenaReleasedAt: "", republishAfterRender: "" },
          }),
        },
        { returnDocument: "after" },
      );
      if (!updated) return conflict();
      return NextResponse.json({
        success: true,
        project: await withSpeakerContact(serializeSprechervideoProject(updated)),
      });
    }

    if (body.releaseForBuchArena === true) {
      if (doc.ownerUsername !== account.username) {
        return NextResponse.json(
          {
            success: false,
            error: "Nur der Projekteigentümer kann die Videos freigeben.",
          },
          { status: 403 },
        );
      }
      if (doc.arenaReleasedAt) {
        return NextResponse.json({
          success: true,
          project: await withSpeakerContact(serializeSprechervideoProject(doc)),
        });
      }
      if (!hasReviewableSprechervideo(doc)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Für die Freigabe muss mindestens ein fertiges Video vorliegen. Warte gegebenenfalls, bis der Export abgeschlossen ist.",
          },
          { status: 409 },
        );
      }
      const now = new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1));
      const released = await col.findOneAndUpdate(
        unchanged,
        { $set: { arenaReleasedAt: now, updatedAt: now } },
        { returnDocument: "after" },
      );
      if (!released) return conflict();
      return NextResponse.json({
        success: true,
        project: await withSpeakerContact(serializeSprechervideoProject(released)),
      });
    }

    if (typeof body.status === "string") {
      if (!isSprechervideoAdmin(account)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Nur das BuchArena-Team kann den Veröffentlichungsstatus ändern.",
          },
          { status: 403 },
        );
      }
      if (
        body.status !== "published" ||
        !doc.arenaReleasedAt ||
        !hasReviewableSprechervideo(doc)
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Das Projekt muss fertig und für BuchArena freigegeben sein.",
          },
          { status: 409 },
        );
      }
      const published = await col.findOneAndUpdate(
        unchanged,
        {
          $set: {
            status: "published",
            updatedAt: new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1)),
          },
        },
        { returnDocument: "after" },
      );
      if (!published) return conflict();
      return NextResponse.json({
        success: true,
        project: await withSpeakerContact(serializeSprechervideoProject(published)),
      });
    }

    if (doc.status !== "draft" && doc.status !== "open_for_speaker") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Dieses Projekt ist bereits in Bearbeitung und kann nicht mehr geändert werden.",
        },
        { status: 409 },
      );
    }

    const nextSlides = body.slides
      ? sanitizeSprechervideoSlideData(body.slides, doc.slides)
      : doc.slides;
    const nextTexts = body.speakerTexts
      ? sanitizeSprechervideoSpeakerTexts(body.speakerTexts, doc.speakerTexts)
      : doc.speakerTexts;

    const overlongSlide = body.slides && findOverlongSprechervideoSlide(nextSlides);
    if (overlongSlide) {
      return NextResponse.json(
        {
          success: false,
          error: sprechervideoSlideTextLimitMessage(overlongSlide),
        },
        { status: 400 },
      );
    }

    const overlongSpeaker =
      body.speakerTexts && findOverlongSprechervideoSpeakerText(nextTexts);
    if (overlongSpeaker) {
      return NextResponse.json(
        {
          success: false,
          error: sprechervideoSpeakerTextLimitMessage(overlongSpeaker),
        },
        { status: 400 },
      );
    }

    let nextStatus = doc.status;
    if (body.submit === true && doc.status === "draft") {
      nextStatus = "open_for_speaker";
    }

    if (nextStatus === "open_for_speaker") {
      const errMsg = validateSprechervideoForSpeakerRelease(
        nextSlides,
        nextTexts,
      );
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
      updatedAt: new Date(Math.max(Date.now(), doc.updatedAt.getTime() + 1)),
    };
    if (typeof body.notes === "string") {
      update.notes = body.notes.trim().slice(0, limits.notes) || undefined;
    }

    const updated = await col.findOneAndUpdate(
      unchanged,
      { $set: update },
      { returnDocument: "after" },
    );
    if (!updated) return conflict();

    return NextResponse.json({
      success: true,
      project: serializeSprechervideoProject(updated),
    });
  } catch (err) {
    console.error("[sprechervideo/projects/[id] PATCH]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** DELETE /api/sprechervideo/projects/[id] */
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
    const oid = parseSprechervideoObjectId(id);
    if (!oid) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID" },
        { status: 400 },
      );
    }

    const col = await getSprechervideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc || !canManageSprechervideo(account, doc)) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden" },
        { status: 404 },
      );
    }
    if (
      doc.status !== "draft" &&
      doc.status !== "open_for_speaker" &&
      !isSprechervideoAdmin(account)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Das Projekt ist bereits in Bearbeitung und kann nicht gelöscht werden.",
        },
        { status: 409 },
      );
    }
    if (doc.status === "audio_ready" || doc.status === "rendering") {
      return NextResponse.json(
        { success: false, error: "Das Video wird gerade erstellt." },
        { status: 409 },
      );
    }

    const deleted = await col.deleteOne({
      _id: oid,
      status: doc.status,
      updatedAt: doc.updatedAt,
    });
    if (!deleted.deletedCount) {
      return NextResponse.json(
        {
          success: false,
          error: "Das Projekt wurde inzwischen geändert. Bitte lade es neu.",
        },
        { status: 409 },
      );
    }

    const keysToDelete: string[] = [];
    for (const audio of doc.slideAudios || []) {
      if (audio?.storageKey) keysToDelete.push(audio.storageKey);
    }
    for (const vid of doc.renderedVideos || []) {
      if (vid?.storageKey) keysToDelete.push(vid.storageKey);
    }
    await Promise.allSettled(keysToDelete.map((k) => deleteSprechervideoAsset(k)));

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[sprechervideo/projects/[id] DELETE]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
