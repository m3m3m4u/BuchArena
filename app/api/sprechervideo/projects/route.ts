import { NextResponse } from "next/server";
import { loadBuchvideoSpeakerContacts } from "@/lib/buchvideo-speaker-contact";
import { getServerAccount } from "@/lib/server-auth";
import { isSprechervideoAdmin } from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  serializeSprechervideoProject,
} from "@/lib/sprechervideo-db";
import { SPRECHERVIDEO_TEXT_LIMITS as limits } from "@/lib/sprechervideo-types";
import {
  findOverlongSprechervideoSlide,
  findOverlongSprechervideoSpeakerText,
  sanitizeSprechervideoSlideData,
  sanitizeSprechervideoSpeakerTexts,
  sprechervideoSlideTextLimitMessage,
  sprechervideoSpeakerTextLimitMessage,
  validateSprechervideoForSpeakerRelease,
} from "@/lib/sprechervideo-validation";

export const runtime = "nodejs";

/** GET /api/sprechervideo/projects — eigene Projekte oder Admin-Übersicht */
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
    const scope = searchParams.get("scope");
    const status = searchParams.get("status");

    const filter: Record<string, unknown> = {};
    if (scope === "all" && !isSprechervideoAdmin(account)) {
      return NextResponse.json(
        { success: false, error: "Kein Zugriff auf fremde Projekte." },
        { status: 403 },
      );
    }
    if (scope !== "all") {
      filter.ownerUsername = account.username;
    }
    if (status && status !== "all") {
      filter.status = status;
    }
    if (searchParams.get("arenaReleased") === "1") {
      filter.arenaReleasedAt = { $exists: true };
    }

    const col = await getSprechervideoProjectsCollection();
    const docs = await col
      .find(filter)
      .sort({ updatedAt: -1 })
      .limit(200)
      .toArray();
    const speakerContacts = await loadBuchvideoSpeakerContacts(
      docs.map((doc) => doc.speakerUsername),
    );

    return NextResponse.json({
      success: true,
      projects: docs.map((doc) => {
        const project = serializeSprechervideoProject(doc);
        const speakerContact = doc.speakerUsername
          ? speakerContacts.get(doc.speakerUsername)
          : undefined;
        return speakerContact ? { ...project, speakerContact } : project;
      }),
    });
  } catch (err) {
    console.error("[sprechervideo/projects GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** POST /api/sprechervideo/projects — neues Projekt anlegen (Entwurf oder direkt für Sprecher freigeben) */
export async function POST(request: Request) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projektdaten." },
        { status: 400 },
      );
    }

    const slides = sanitizeSprechervideoSlideData(body.slides);
    const speakerTexts = sanitizeSprechervideoSpeakerTexts(body.speakerTexts);
    const submitForSpeaker = Boolean(body.submit);

    const overlongSlide = findOverlongSprechervideoSlide(slides);
    if (overlongSlide) {
      return NextResponse.json(
        { success: false, error: sprechervideoSlideTextLimitMessage(overlongSlide) },
        { status: 400 },
      );
    }

    const overlongSpeaker = findOverlongSprechervideoSpeakerText(speakerTexts);
    if (overlongSpeaker) {
      return NextResponse.json(
        {
          success: false,
          error: sprechervideoSpeakerTextLimitMessage(overlongSpeaker),
        },
        { status: 400 },
      );
    }

    if (!slides.sprecherName.trim()) {
      return NextResponse.json(
        { success: false, error: "Sprechername auf Folie 1 ist erforderlich." },
        { status: 400 },
      );
    }

    if (submitForSpeaker) {
      const errMsg = validateSprechervideoForSpeakerRelease(
        slides,
        speakerTexts,
      );
      if (errMsg) {
        return NextResponse.json(
          { success: false, error: errMsg },
          { status: 400 },
        );
      }
    }

    const now = new Date();
    const col = await getSprechervideoProjectsCollection();
    const result = await col.insertOne({
      ownerUsername: account.username,
      status: submitForSpeaker ? "open_for_speaker" : "draft",
      slides,
      speakerTexts,
      slideAudios: [null, null, null, null, null],
      renderedVideos: [],
      notes:
        typeof body.notes === "string"
          ? body.notes.trim().slice(0, limits.notes) || undefined
          : undefined,
      createdAt: now,
      updatedAt: now,
    });

    const created = await col.findOne({ _id: result.insertedId });
    return NextResponse.json(
      {
        success: true,
        project: created ? serializeSprechervideoProject(created) : null,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[sprechervideo/projects POST]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
