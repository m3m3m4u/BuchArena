/**
 * Serialized single-concurrency render queue for Reel MP4 videos.
 * Prevents concurrent FFmpeg processes from overloading CPU/RAM.
 */

import { ObjectId, type WithId } from "mongodb";
import {
  getBucharenaReelVorlagenCollection,
  getBucharenaSubmissionsCollection,
  type BucharenaReelVorlageDoc,
} from "@/lib/bucharena-db";
import { buildReelVideoFileName } from "@/lib/reel-export-utils";
import {
  computeReelContentHash,
  getReelAuthorLabel,
  type ReelSlideData,
} from "@/lib/reel-types";
import { renderReelMp4 } from "@/lib/reel-video-render";
import {
  deleteReelVideoAsset,
  putReelVideoAsset,
  REEL_VIDEO_STORAGE_PREFIX,
} from "@/lib/reel-video-storage";

const CHECK_INTERVAL_MS = 20_000;
const INITIAL_DELAY_MS = 12_000;
const STALE_RENDER_MS = 10 * 60_000;

let workerStarted = false;
let processingQueue = false;
const activePromises = new Map<string, Promise<void>>();
const waiters = new Map<string, (() => void)[]>();

export function vorlageToReelSlideData(
  v: Partial<BucharenaReelVorlageDoc>,
): ReelSlideData {
  return {
    buchtitel: v.buchtitel ?? "",
    untertitel: v.untertitel ?? "",
    autorName: v.autorName ?? "",
    geschlecht: getReelAuthorLabel(v.geschlecht),
    erscheinungsjahr: v.erscheinungsjahr ?? "",
    genre: v.genre ?? "",
    verlag: v.verlag ?? "",
    coverDesign: v.coverDesign ?? "",
    hintergrund: v.hintergrund ?? "",
    coverImg: v.coverImg,
    thema: v.thema ?? "",
    hauptfigur: v.hauptfigur ?? "",
    inhalte: v.inhalte ?? "",
    autorHerkunft: v.autorHerkunft ?? "",
    autorBeruf: v.autorBeruf ?? "",
    autorStil: v.autorStil ?? "",
    autorImg: v.autorImg,
  };
}

function notifyWaiters(id: string) {
  const list = waiters.get(id);
  if (!list) return;
  waiters.delete(id);
  for (const fn of list) fn();
}

async function renderSingleVorlage(vorlageId: ObjectId): Promise<void> {
  const idHex = vorlageId.toHexString();
  const col = await getBucharenaReelVorlagenCollection();
  const doc = await col.findOne({ _id: vorlageId });
  if (!doc) return;

  const slideData = vorlageToReelSlideData(doc);
  const musikTrackId = doc.musikTrackId ?? null;
  const contentHash = computeReelContentHash(slideData, musikTrackId);
  const oldStorageKey = doc.renderedVideo?.storageKey;

  try {
    const { buffer, durationSec } = await renderReelMp4(slideData, {
      musikTrackId,
    });
    const fileName = buildReelVideoFileName(doc.buchtitel, doc.autorName);
    const storageKey = `${REEL_VIDEO_STORAGE_PREFIX}${idHex}/reel_${Date.now()}.mp4`;
    await putReelVideoAsset(storageKey, buffer, "video/mp4");

    const now = new Date();
    const subCol = await getBucharenaSubmissionsCollection();
    const autorFull = doc.autorName?.trim() || "Unbekannt";
    const geschlecht = getReelAuthorLabel(doc.geschlecht);
    const sharedSubFields = {
      vorlageId: idHex,
      bookTitle: doc.buchtitel,
      author: autorFull,
      genre: doc.genre || "Sonstiges",
      geschlecht,
      beschreibung: doc.beschreibung || "",
      ...(doc.instagram !== undefined ? { instagram: doc.instagram } : {}),
      notes: doc.notiz || "Erstellt mit dem Reel-Editor",
      fileName,
      fileSize: buffer.byteLength,
      filePath: storageKey,
      files: [
        {
          fileName,
          fileSize: buffer.byteLength,
          filePath: storageKey,
        },
      ],
      videoStorageKey: storageKey,
      videoFileName: fileName,
      videoSizeBytes: buffer.byteLength,
      videoDurationSec: durationSec,
      updatedAt: now,
    };

    let submissionId = doc.submissionId;
    if (submissionId && ObjectId.isValid(submissionId)) {
      const existingSub = await subCol.findOne(
        { _id: new ObjectId(submissionId) },
        { projection: { status: 1, videoStorageKey: 1 } },
      );
      // Only update in place if it is already a new MP4 submission.
      // Leave legacy PPTX-only submissions untouched and create a new MP4 submission instead.
      if (existingSub && existingSub.videoStorageKey) {
        await subCol.updateOne(
          { _id: new ObjectId(submissionId) },
          {
            $set: {
              ...sharedSubFields,
              ...(existingSub.status === "withdrawn" ? { status: "pending" } : {}),
            },
          },
        );
      } else {
        submissionId = undefined;
      }
    } else {
      submissionId = undefined;
    }

    // Re-read vorlage to avoid inserting a duplicate submission or uploading orphaned MP4s if deleted/submitted meanwhile.
    const latestDoc = await col.findOne(
      { _id: vorlageId },
      { projection: { submissionId: 1 } },
    );
    if (!latestDoc) {
      await deleteReelVideoAsset(storageKey);
      return;
    }
    if (latestDoc.submissionId && ObjectId.isValid(latestDoc.submissionId)) {
      submissionId = latestDoc.submissionId;
      await subCol.updateOne(
        { _id: new ObjectId(submissionId) },
        {
          $set: {
            ...sharedSubFields,
          },
        },
      );
    } else if (!submissionId) {
      const inserted = await subCol.insertOne({
        ...sharedSubFields,
        ageRange: "Alle Altersgruppen",
        submittedBy: doc.username,
        status: "pending",
        type: "reel",
        createdAt: now,
      });
      submissionId = inserted.insertedId.toHexString();
    }

    await col.updateOne(
      { _id: vorlageId },
      {
        $set: {
          contentHash,
          submissionId,
          renderedVideo: {
            status: "ready",
            storageKey,
            fileName,
            sizeBytes: buffer.byteLength,
            durationSec,
            musikTrackId,
            contentHash,
            renderedAt: now,
          },
          updatedAt: now,
        },
      },
    );

    if (oldStorageKey && oldStorageKey !== storageKey) {
      await deleteReelVideoAsset(oldStorageKey);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[reel-video-worker] Render-Fehler für ${idHex}:`, err);
    await col.updateOne(
      { _id: vorlageId },
      {
        $set: {
          "renderedVideo.status": "failed",
          "renderedVideo.error": msg.slice(0, 500),
          "renderedVideo.renderedAt": new Date(),
        },
      },
    );
  }
}

export async function processReelVideoQueue(): Promise<void> {
  if (processingQueue) return;
  processingQueue = true;

  try {
    const col = await getBucharenaReelVorlagenCollection();
    const staleBefore = new Date(Date.now() - STALE_RENDER_MS);

    for (;;) {
      const activeIds = Array.from(activePromises.keys()).map((hex) => new ObjectId(hex));
      const claimed = await col.findOneAndUpdate(
        {
          "renderedVideo.status": "rendering",
          ...(activeIds.length ? { _id: { $nin: activeIds } } : {}),
          $or: [
            { "renderedVideo.claimedAt": { $exists: false } },
            { "renderedVideo.claimedAt": { $lt: staleBefore } },
          ],
        },
        {
          $set: { "renderedVideo.claimedAt": new Date() },
        },
        { sort: { updatedAt: 1 }, projection: { _id: 1 }, returnDocument: "after" },
      );

      if (!claimed?._id) break;
      const idHex = claimed._id.toHexString();

      const promise = renderSingleVorlage(claimed._id).finally(() => {
        activePromises.delete(idHex);
        notifyWaiters(idHex);
      });
      activePromises.set(idHex, promise);
      await promise;
    }
  } catch (err) {
    console.error("[reel-video-worker] Queue-Fehler:", err);
  } finally {
    processingQueue = false;
  }
}

/**
 * Marks a Reel vorlage as rendering, triggers the serialized worker queue, and waits
 * up to `waitMs` milliseconds for completion so typical ~3s renders return immediately.
 */
export async function enqueueAndRenderReelVorlage(
  vorlageId: string | ObjectId,
  options?: { waitMs?: number },
): Promise<WithId<BucharenaReelVorlageDoc> | null> {
  const oid =
    typeof vorlageId === "string" ? new ObjectId(vorlageId) : vorlageId;
  const idHex = oid.toHexString();
  const col = await getBucharenaReelVorlagenCollection();
  const existing = await col.findOne({ _id: oid });
  if (!existing) return null;

  const slideData = vorlageToReelSlideData(existing);
  const contentHash = computeReelContentHash(
    slideData,
    existing.musikTrackId ?? null,
  );

  // Already rendering? Just wait up to waitMs.
  const isAlreadyRendering =
    existing.renderedVideo?.status === "rendering" && activePromises.has(idHex);

  if (!isAlreadyRendering) {
    const now = new Date();
    await col.updateOne(
      { _id: oid },
      {
        $set: {
          contentHash,
          "renderedVideo.status": "rendering",
          "renderedVideo.musikTrackId": existing.musikTrackId ?? null,
          "renderedVideo.contentHash": contentHash,
          "renderedVideo.error": undefined,
          "renderedVideo.renderedAt": now,
          updatedAt: now,
        },
        $unset: {
          "renderedVideo.claimedAt": "",
        },
      },
    );
  }

  const waitMs = options?.waitMs ?? 25_000;
  let resolver: (() => void) | null = null;
  const donePromise = new Promise<void>((resolve) => {
    resolver = resolve;
    const list = waiters.get(idHex) ?? [];
    list.push(resolve);
    waiters.set(idHex, list);
  });

  // Trigger queue asynchronously so serialized execution is preserved.
  setTimeout(() => {
    void processReelVideoQueue();
  }, 10);

  if (waitMs > 0) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        donePromise,
        new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      if (resolver) {
        const list = waiters.get(idHex);
        if (list) {
          const next = list.filter((fn) => fn !== resolver);
          if (next.length) waiters.set(idHex, next);
          else waiters.delete(idHex);
        }
      }
    }
  }

  return col.findOne({ _id: oid });
}

export function startReelVideoWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  setTimeout(() => void processReelVideoQueue(), INITIAL_DELAY_MS);
  const timer = setInterval(() => void processReelVideoQueue(), CHECK_INTERVAL_MS);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
