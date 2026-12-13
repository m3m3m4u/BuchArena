import { NextResponse } from "next/server";
import {
  getBuchvideoProjectsCollection,
  parseBuchvideoObjectId,
  serializeBuchvideoProject,
  type BuchvideoSlideAudioDoc,
} from "@/lib/buchvideo-db";
import { probeAudioBufferDurationSec } from "@/lib/buchvideo-render";
import {
  BUCHVIDEO_STORAGE_PREFIX,
  deleteBuchvideoAsset,
  putBuchvideoAsset,
} from "@/lib/buchvideo-storage";
import {
  STANDARD_VIDEO_VARIANTS,
  type BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";
import { enqueueBuchvideoRenderJob } from "@/lib/buchvideo-worker";
import { getUsersCollection } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/server-auth";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
const ALLOWED_EXTS = new Set(["mp3", "wav", "m4a", "ogg", "aac"]);

interface RouteContext {
  params: Promise<{ id: string; slide: string }>;
}

function parseSlideNum(raw: string): BuchvideoSlideNumber | null {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
  return null;
}

function getMimeForExt(ext: string, fallback?: string): string {
  switch (ext) {
    case "mp3":
      return "audio/mpeg";
    case "wav":
      return "audio/wav";
    case "m4a":
      return "audio/mp4";
    case "ogg":
      return "audio/ogg";
    case "aac":
      return "audio/aac";
    default:
      return fallback || "audio/mpeg";
  }
}

/** POST /api/buchvideo/sprecher/[id]/audio/[slide] */
export async function POST(request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id, slide } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    const slideNum = parseSlideNum(slide);
    if (!oid || !slideNum) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID oder Foliennummer." },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden." },
        { status: 404 },
      );
    }

    if (doc.status === "draft") {
      return NextResponse.json(
        { success: false, error: "Entwürfe können nicht eingesprochen werden." },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Audiodatei ist erforderlich." },
        { status: 400 },
      );
    }

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return NextResponse.json(
        {
          success: false,
          error: "Erlaubte Formate: MP3, WAV, M4A, OGG oder AAC.",
        },
        { status: 400 },
      );
    }

    if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: "Audiodatei darf maximal 30 MB groß sein.",
        },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const durationSec = await probeAudioBufferDurationSec(bytes, ext);
    if (durationSec <= 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Die Audiodatei konnte nicht gelesen werden. Bitte prüfe das Format (z. B. MP3 oder WAV).",
        },
        { status: 400 },
      );
    }

    const mimeType = getMimeForExt(ext, file.type);
    const safeFileName = file.name.replace(/[^a-zA-Z0-9äöüÄÖÜß._-]/g, "_");
    const storageKey = `${BUCHVIDEO_STORAGE_PREFIX}${id}/audio/slide-${slideNum}_${Date.now()}_${safeFileName}`;

    await putBuchvideoAsset(storageKey, bytes, mimeType);

    // Delete old audio for this slide if present
    const prevAudio = doc.slideAudios?.[slideNum - 1];
    if (prevAudio?.storageKey && prevAudio.storageKey !== storageKey) {
      await deleteBuchvideoAsset(prevAudio.storageKey);
    }

    const now = new Date();
    const audioDoc: BuchvideoSlideAudioDoc = {
      slideNumber: slideNum,
      storageKey,
      fileName: file.name,
      mimeType,
      sizeBytes: bytes.byteLength,
      durationSec,
      uploadedBy: account.username,
      uploadedAt: now,
    };

    const setFields: Record<string, unknown> = {
      [`slideAudios.${slideNum - 1}`]: audioDoc,
      updatedAt: now,
    };

    // Auto-claim if project was still open
    if (!doc.speakerUsername) {
      let speakerDisplayName = account.username;
      try {
        const users = await getUsersCollection();
        const u = await users.findOne(
          { username: account.username },
          { projection: { "speakerProfile.name": 1, "profile.name": 1 } },
        );
        speakerDisplayName =
          u?.speakerProfile?.name?.value?.trim() ||
          u?.profile?.name?.value?.trim() ||
          account.username;
      } catch {
        // Fallback to username
      }
      setFields.speakerUsername = account.username;
      setFields.speakerDisplayName = speakerDisplayName;
      setFields.claimedAt = now;
      setFields.status = "speaker_claimed";
    } else if (doc.status === "open_for_speaker") {
      setFields.status = "speaker_claimed";
    }

    const updated = await col.findOneAndUpdate(
      { _id: oid },
      { $set: setFields },
      { returnDocument: "after" },
    );

    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden." },
        { status: 404 },
      );
    }

    const allFivePresent = [0, 1, 2, 3, 4].every((idx) =>
      Boolean(updated.slideAudios?.[idx]?.storageKey),
    );

    let renderJobId: string | null = null;
    if (allFivePresent) {
      renderJobId = await enqueueBuchvideoRenderJob(
        oid,
        STANDARD_VIDEO_VARIANTS,
        account.username,
      );
    }

    const latest = await col.findOne({ _id: oid });
    return NextResponse.json({
      success: true,
      allFiveComplete: allFivePresent,
      renderJobId,
      project: latest ? serializeBuchvideoProject(latest) : serializeBuchvideoProject(updated),
    });
  } catch (err) {
    console.error("[buchvideo/sprecher/[id]/audio/[slide] POST]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Hochladen der Audiodatei." },
      { status: 500 },
    );
  }
}

/** DELETE /api/buchvideo/sprecher/[id]/audio/[slide] */
export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const account = await requireAdmin();
    if (!account) {
      return NextResponse.json(
        { success: false, error: "Nur für Administratoren." },
        { status: 403 },
      );
    }

    const { id, slide } = await context.params;
    const oid = parseBuchvideoObjectId(id);
    const slideNum = parseSlideNum(slide);
    if (!oid || !slideNum) {
      return NextResponse.json(
        { success: false, error: "Ungültige Projekt-ID oder Foliennummer." },
        { status: 400 },
      );
    }

    const col = await getBuchvideoProjectsCollection();
    const doc = await col.findOne({ _id: oid });
    if (!doc) {
      return NextResponse.json(
        { success: false, error: "Projekt nicht gefunden." },
        { status: 404 },
      );
    }

    const existingAudio = doc.slideAudios?.[slideNum - 1];
    if (existingAudio?.storageKey) {
      await deleteBuchvideoAsset(existingAudio.storageKey);
    }

    const setFields: Record<string, unknown> = {
      [`slideAudios.${slideNum - 1}`]: null,
      updatedAt: new Date(),
    };
    if (
      doc.status === "audio_ready" ||
      doc.status === "rendered" ||
      doc.status === "render_error"
    ) {
      setFields.status = doc.speakerUsername
        ? "speaker_claimed"
        : "open_for_speaker";
    }

    const updated = await col.findOneAndUpdate(
      { _id: oid },
      { $set: setFields },
      { returnDocument: "after" },
    );

    return NextResponse.json({
      success: true,
      project: updated ? serializeBuchvideoProject(updated) : null,
    });
  } catch (err) {
    console.error("[buchvideo/sprecher/[id]/audio/[slide] DELETE]", err);
    return NextResponse.json(
      { success: false, error: "Fehler beim Löschen der Audiodatei." },
      { status: 500 },
    );
  }
}
