import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import {
  getBucharenaReelVorlagenCollection,
  getBucharenaSubmissionsCollection,
  toObjectId,
} from "@/lib/bucharena-db";
import { getServerAccount } from "@/lib/server-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { buildReelVideoFileName } from "@/lib/reel-export-utils";
import { computeReelContentHash, getReelAuthorLabel } from "@/lib/reel-types";
import {
  enqueueAndRenderReelVorlage,
  vorlageToReelSlideData,
} from "@/lib/reel-video-worker";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * POST /api/bucharena/reel-vorlagen/[id]/submit
 * Ensures an up-to-date MP4 video is rendered and submits/updates the entry in bucharenasubmissions.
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

    const allowed = checkRateLimit(`reel-submit:${account.username}`, 8, 60_000);
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Zu viele Einreichungen. Bitte warte etwas." },
        { status: 429 },
      );
    }

    const vorlagenCol = await getBucharenaReelVorlagenCollection();
    let vorlage = await vorlagenCol.findOne({
      _id: toObjectId(id),
      username: account.username,
    });
    if (!vorlage) {
      return NextResponse.json(
        { success: false, error: "Vorlage nicht gefunden" },
        { status: 404 },
      );
    }

    const expectedHash = computeReelContentHash(
      vorlageToReelSlideData(vorlage),
      vorlage.musikTrackId ?? null,
    );
    const hasCurrentVideo =
      vorlage.renderedVideo?.status === "ready" &&
      Boolean(vorlage.renderedVideo.storageKey) &&
      vorlage.renderedVideo.contentHash === expectedHash;

    if (!hasCurrentVideo) {
      const rendered = await enqueueAndRenderReelVorlage(id, { waitMs: 25_000 });
      if (rendered) vorlage = rendered;
    }

    const autorFull = vorlage.autorName?.trim() || "Unbekannt";
    const videoFileName =
      vorlage.renderedVideo?.fileName ||
      buildReelVideoFileName(vorlage.buchtitel, autorFull);
    const videoStorageKey = vorlage.renderedVideo?.storageKey;
    const videoSizeBytes = vorlage.renderedVideo?.sizeBytes ?? 0;
    const videoDurationSec = vorlage.renderedVideo?.durationSec;
    const now = new Date();
    const subCol = await getBucharenaSubmissionsCollection();

    let submissionId = vorlage.submissionId;
    let existingSubHasVideo = false;
    if (submissionId && ObjectId.isValid(submissionId)) {
      const existingSub = await subCol.findOne(
        { _id: new ObjectId(submissionId) },
        { projection: { videoStorageKey: 1 } },
      );
      existingSubHasVideo = Boolean(existingSub?.videoStorageKey);
    }

    if (submissionId && ObjectId.isValid(submissionId) && existingSubHasVideo) {
      await subCol.updateOne(
        { _id: new ObjectId(submissionId) },
        {
          $set: {
            vorlageId: id,
            bookTitle: vorlage.buchtitel,
            author: autorFull,
            genre: vorlage.genre || "Sonstiges",
            geschlecht: getReelAuthorLabel(vorlage.geschlecht),
            beschreibung: vorlage.beschreibung || "",
            instagram: vorlage.instagram || "",
            notes: vorlage.notiz || "Erstellt mit dem Reel-Editor",
            ...(videoStorageKey
              ? {
                  videoStorageKey,
                  videoFileName,
                  videoSizeBytes,
                  videoDurationSec,
                  fileName: videoFileName,
                  fileSize: videoSizeBytes,
                  filePath: videoStorageKey,
                }
              : {}),
            updatedAt: now,
          },
        },
      );
    } else {
      const subResult = await subCol.insertOne({
        vorlageId: id,
        bookTitle: vorlage.buchtitel,
        author: autorFull,
        genre: vorlage.genre || "Sonstiges",
        ageRange: "Alle Altersgruppen",
        fileName: videoFileName,
        fileSize: videoSizeBytes,
        filePath: videoStorageKey || "",
        files: videoStorageKey
          ? [
              {
                fileName: videoFileName,
                fileSize: videoSizeBytes,
                filePath: videoStorageKey,
              },
            ]
          : [],
        videoStorageKey,
        videoFileName,
        videoSizeBytes,
        videoDurationSec,
        notes: vorlage.notiz || "Erstellt mit dem Reel-Editor",
        beschreibung: vorlage.beschreibung || "",
        geschlecht: getReelAuthorLabel(vorlage.geschlecht),
        instagram: vorlage.instagram || "",
        submittedBy: account.username,
        status: "pending",
        type: "reel",
        createdAt: now,
        updatedAt: now,
      });
      submissionId = subResult.insertedId.toHexString();
      await vorlagenCol.updateOne(
        { _id: toObjectId(id) },
        { $set: { submissionId, updatedAt: now } },
      );
    }

    return NextResponse.json({
      success: true,
      submissionId,
      renderedVideo: vorlage.renderedVideo,
      message: "Reel erfolgreich eingereicht!",
    });
  } catch (error) {
    console.error("Fehler beim Einreichen:", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/bucharena/reel-vorlagen/[id]/submit
 * Withdraws a submitted reel (sets submission status to "withdrawn" and clears submissionId).
 */
export async function DELETE(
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

    const vorlagenCol = await getBucharenaReelVorlagenCollection();
    const vorlage = await vorlagenCol.findOne({
      _id: toObjectId(id),
      username: account.username,
    });
    if (!vorlage) {
      return NextResponse.json(
        { success: false, error: "Vorlage nicht gefunden" },
        { status: 404 },
      );
    }
    if (!vorlage.submissionId) {
      return NextResponse.json(
        { success: false, error: "Keine aktive Einreichung" },
        { status: 400 },
      );
    }

    const subCol = await getBucharenaSubmissionsCollection();
    const subId = toObjectId(vorlage.submissionId);
    const sub = await subCol.findOne({ _id: subId });
    if (sub && sub.status !== "approved" && sub.status !== "done") {
      await subCol.updateOne(
        { _id: subId },
        { $set: { status: "withdrawn", updatedAt: new Date() } },
      );
    }

    await vorlagenCol.updateOne(
      { _id: toObjectId(id) },
      { $unset: { submissionId: "" }, $set: { updatedAt: new Date() } },
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Fehler beim Zurückziehen:", error);
    return NextResponse.json(
      { success: false, error: "Interner Serverfehler" },
      { status: 500 },
    );
  }
}
