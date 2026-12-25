import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  serializeBuchvideoProject,
} from "@/lib/buchvideo-db";
import { BUCHVIDEO_TEXT_LIMITS as limits } from "@/lib/buchvideo-types";
import {
  findOverlongSlide,
  findOverlongSpeakerText,
  sanitizeSlideData,
  sanitizeSpeakerTexts,
  slideTextLimitMessage,
  speakerTextLimitMessage,
  validateProjectForSpeakerRelease,
} from "@/lib/buchvideo-validation";
import { getUsersCollection } from "@/lib/mongodb";
import { loadBuchvideoSpeakerContacts } from "@/lib/buchvideo-speaker-contact";
import { isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getServerAccount } from "@/lib/server-auth";

export const runtime = "nodejs";

/** GET /api/buchvideo/projects — eigene Projekte oder Studio-Übersicht */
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
    if (scope === "all" && !isBuchvideoAdmin(account)) {
      return NextResponse.json({ success: false, error: "Kein Zugriff auf fremde Projekte." }, { status: 403 });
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

    const col = await getBuchvideoProjectsCollection();
    const docs = await col.find(filter).sort({ updatedAt: -1 }).limit(200).toArray();
    const speakerContacts = await loadBuchvideoSpeakerContacts(docs.map((doc) => doc.speakerUsername));

    return NextResponse.json({
      success: true,
      projects: docs.map((doc) => {
        const project = serializeBuchvideoProject(doc);
        const speakerContact = doc.speakerUsername ? speakerContacts.get(doc.speakerUsername) : undefined;
        return speakerContact ? { ...project, speakerContact } : project;
      }),
    });
  } catch (err) {
    console.error("[buchvideo/projects GET]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/** POST /api/buchvideo/projects — neues Projekt anlegen (Entwurf oder direkt für Sprecher freigeben) */
export async function POST(request: Request) {
  try {
    const account = await getServerAccount();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Bitte melde dich an." },
        { status: 401 },
      );
    }

    const body = await request.json();
    const slides = sanitizeSlideData(body.slides);
    const speakerTexts = sanitizeSpeakerTexts(body.speakerTexts);
    const submitForSpeaker = Boolean(body.submit);

    const overlongSlide = findOverlongSlide(slides);
    if (overlongSlide) {
      return NextResponse.json(
        { success: false, error: slideTextLimitMessage(overlongSlide) },
        { status: 400 },
      );
    }

    const overlongSpeakerSlide = findOverlongSpeakerText(speakerTexts);
    if (overlongSpeakerSlide) {
      return NextResponse.json(
        { success: false, error: speakerTextLimitMessage(overlongSpeakerSlide) },
        { status: 400 },
      );
    }

    if (!slides.buchtitel.trim()) {
      return NextResponse.json(
        { success: false, error: "Buchtitel ist erforderlich." },
        { status: 400 },
      );
    }

    if (submitForSpeaker) {
      const validationErr = validateProjectForSpeakerRelease(
        slides,
        speakerTexts,
      );
      if (validationErr) {
        return NextResponse.json(
          { success: false, error: validationErr },
          { status: 400 },
        );
      }
    }

    let authorInstagram =
      typeof body.authorInstagram === "string"
        ? body.authorInstagram.trim().slice(0, limits.authorInstagram)
        : "";
    if (!authorInstagram) {
      try {
        const users = await getUsersCollection();
        const userDoc = await users.findOne(
          { username: account.username },
          { projection: { "profile.socialInstagram": 1 } },
        );
        const ig = userDoc?.profile?.socialInstagram?.value?.trim();
        if (ig) authorInstagram = ig.slice(0, limits.authorInstagram);
      } catch {
        // Ignore profile lookup errors
      }
    }

    const now = new Date();
    const col = await getBuchvideoProjectsCollection();
    const result = await col.insertOne({
      ownerUsername: account.username,
      authorInstagram: authorInstagram || undefined,
      status: submitForSpeaker ? "open_for_speaker" : "draft",
      slides,
      speakerTexts,
      slideAudios: [null, null, null, null, null],
      renderedVideos: [],
      notes:
        typeof body.notes === "string"
          ? body.notes.trim().slice(0, limits.notes)
          : undefined,
      createdAt: now,
      updatedAt: now,
    });

    const created = await col.findOne({ _id: result.insertedId });
    return NextResponse.json(
      {
        success: true,
        project: created ? serializeBuchvideoProject(created) : null,
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[buchvideo/projects POST]", err);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
