/**
 * Hintergrund-Worker für Buchvideo v6 MP4-Rendering.
 * Läuft über instrumentation.ts in der Node.js-Runtime.
 */

import { ObjectId } from "mongodb";
import {
  getBuchvideoProjectsCollection,
  getBuchvideoRenderJobsCollection,
  serializeBuchvideoProject,
  type BuchvideoRenderedVideoDoc,
} from "@/lib/buchvideo-db";
import { renderBuchvideoVariant } from "@/lib/buchvideo-render";
import {
  BUCHVIDEO_STORAGE_PREFIX,
  deleteBuchvideoAsset,
  putBuchvideoAsset,
} from "@/lib/buchvideo-storage";
import {
  getVideoFileName,
  type BuchvideoVariantSpec,
} from "@/lib/buchvideo-types";

const CHECK_INTERVAL_MS = 15_000;
const INITIAL_DELAY_MS = 10_000;
const STALE_PROCESSING_MS = 15 * 60 * 1000;

let workerStarted = false;
let tickRunning = false;

async function processSingleRenderJob(jobId: ObjectId): Promise<void> {
  const jobsCol = await getBuchvideoRenderJobsCollection();
  const projectsCol = await getBuchvideoProjectsCollection();

  const job = await jobsCol.findOne({ _id: jobId });
  if (!job) return;

  const projectDoc = await projectsCol.findOne({ _id: job.projectId });
  if (!projectDoc) {
    await jobsCol.updateOne(
      { _id: jobId },
      {
        $set: {
          status: "failed",
          error: "Projekt wurde nicht gefunden.",
          finishedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
    return;
  }

  const projectDto = serializeBuchvideoProject(projectDoc);
  const projectIdHex = projectDto.id;

  await projectsCol.updateOne(
    { _id: projectDoc._id },
    { $set: { status: "rendering", renderError: undefined, updatedAt: new Date() } },
  );

  let anyFailed = false;
  const errors: string[] = [];

  for (const variant of job.variants) {
    try {
      // Mark variant rendering
      await projectsCol.updateOne(
        { _id: projectDoc._id, "renderedVideos.variantKey": variant.key },
        {
          $set: {
            "renderedVideos.$.status": "rendering",
            "renderedVideos.$.error": undefined,
            updatedAt: new Date(),
          },
        },
      );

      // Find previous storageKey to clean up after replacement
      const currentProj = await projectsCol.findOne({ _id: projectDoc._id });
      const prevEntry = currentProj?.renderedVideos?.find(
        (v) => v.variantKey === variant.key,
      );
      const oldStorageKey = prevEntry?.storageKey;

      const { buffer, durationSec } = await renderBuchvideoVariant(
        projectDto,
        variant,
      );

      const fileName = getVideoFileName(
        projectDto.slides.buchtitel,
        projectDto.slides.autorName,
        variant,
      );
      const storageKey = `${BUCHVIDEO_STORAGE_PREFIX}${projectIdHex}/videos/${variant.key}_${Date.now()}.mp4`;
      await putBuchvideoAsset(storageKey, buffer, "video/mp4");

      if (oldStorageKey && oldStorageKey !== storageKey) {
        await deleteBuchvideoAsset(oldStorageKey);
      }

      const now = new Date();
      await projectsCol.updateOne(
        { _id: projectDoc._id, "renderedVideos.variantKey": variant.key },
        {
          $set: {
            "renderedVideos.$.status": "ready",
            "renderedVideos.$.storageKey": storageKey,
            "renderedVideos.$.fileName": fileName,
            "renderedVideos.$.sizeBytes": buffer.byteLength,
            "renderedVideos.$.durationSec": durationSec,
            "renderedVideos.$.renderedAt": now,
            "renderedVideos.$.error": undefined,
            updatedAt: now,
          },
        },
      );
    } catch (err) {
      anyFailed = true;
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${variant.label}: ${msg}`);
      console.error(
        `[buchvideo-worker] Render-Fehler für ${projectIdHex} / ${variant.key}:`,
        err,
      );
      await projectsCol.updateOne(
        { _id: projectDoc._id, "renderedVideos.variantKey": variant.key },
        {
          $set: {
            "renderedVideos.$.status": "failed",
            "renderedVideos.$.error": msg.slice(0, 500),
            updatedAt: new Date(),
          },
        },
      );
    }
  }

  const finishedAt = new Date();
  await jobsCol.updateOne(
    { _id: jobId },
    {
      $set: {
        status: anyFailed ? "failed" : "done",
        error: errors.length > 0 ? errors.join(" | ").slice(0, 1000) : undefined,
        finishedAt,
        updatedAt: finishedAt,
      },
    },
  );

  // Refresh project status based on renderedVideos + current status
  const latestProj = await projectsCol.findOne({ _id: projectDoc._id });
  if (latestProj) {
    const nextStatus = anyFailed
      ? "render_error"
      : latestProj.status === "published"
        ? "published"
        : "rendered";
    await projectsCol.updateOne(
      { _id: projectDoc._id },
      {
        $set: {
          status: nextStatus,
          renderError:
            errors.length > 0 ? errors.join(" | ").slice(0, 1000) : undefined,
          updatedAt: finishedAt,
        },
      },
    );
  }
}

export async function processBuchvideoQueue(): Promise<void> {
  if (tickRunning) return;
  tickRunning = true;

  try {
    const jobsCol = await getBuchvideoRenderJobsCollection();
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_PROCESSING_MS);

    // Recover stale jobs
    await jobsCol.updateMany(
      {
        status: "processing",
        startedAt: { $lt: staleThreshold },
      },
      {
        $set: {
          status: "queued",
          updatedAt: now,
        },
      },
    );

    const nextJob = await jobsCol.findOneAndUpdate(
      { status: "queued" },
      {
        $set: { status: "processing", startedAt: now, updatedAt: now },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, returnDocument: "after" },
    );

    if (nextJob?._id) {
      await processSingleRenderJob(nextJob._id);
      // Immediately check if more queued jobs exist
      const moreQueued = await jobsCol.countDocuments({ status: "queued" });
      if (moreQueued > 0) {
        setTimeout(() => {
          void processBuchvideoQueue();
        }, 250);
      }
    }
  } catch (err) {
    console.error("[buchvideo-worker] Queue-Fehler:", err);
  } finally {
    tickRunning = false;
  }
}

export function triggerBuchvideoWorker(): void {
  setTimeout(() => {
    void processBuchvideoQueue();
  }, 50);
}

export async function enqueueBuchvideoRenderJob(
  projectId: string | ObjectId,
  variants: BuchvideoVariantSpec[],
  requestedBy: string,
): Promise<string> {
  const oid =
    typeof projectId === "string" ? new ObjectId(projectId) : projectId;
  const projectsCol = await getBuchvideoProjectsCollection();
  const jobsCol = await getBuchvideoRenderJobsCollection();

  const proj = await projectsCol.findOne({ _id: oid });
  if (!proj) {
    throw new Error("Projekt nicht gefunden.");
  }

  const now = new Date();
  const existingVideos: BuchvideoRenderedVideoDoc[] = Array.isArray(
    proj.renderedVideos,
  )
    ? [...proj.renderedVideos]
    : [];

  for (const variant of variants) {
    const idx = existingVideos.findIndex((v) => v.variantKey === variant.key);
    const pendingEntry: BuchvideoRenderedVideoDoc = {
      variantKey: variant.key,
      label: variant.label,
      aspect: variant.aspect,
      slides: variant.slides,
      status: "pending",
      storageKey: idx >= 0 ? existingVideos[idx].storageKey : undefined,
      fileName: idx >= 0 ? existingVideos[idx].fileName : undefined,
      sizeBytes: idx >= 0 ? existingVideos[idx].sizeBytes : undefined,
      durationSec: idx >= 0 ? existingVideos[idx].durationSec : undefined,
      renderedAt: idx >= 0 ? existingVideos[idx].renderedAt : undefined,
    };
    if (idx >= 0) {
      existingVideos[idx] = pendingEntry;
    } else {
      existingVideos.push(pendingEntry);
    }
  }

  await projectsCol.updateOne(
    { _id: oid },
    {
      $set: {
        renderedVideos: existingVideos,
        status: "audio_ready",
        renderError: undefined,
        updatedAt: now,
      },
    },
  );

  const jobRes = await jobsCol.insertOne({
    projectId: oid,
    variants,
    requestedBy,
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });

  triggerBuchvideoWorker();
  return jobRes.insertedId.toHexString();
}

export function startBuchvideoWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  setTimeout(() => {
    void processBuchvideoQueue();
  }, INITIAL_DELAY_MS);

  const timer = setInterval(() => {
    void processBuchvideoQueue();
  }, CHECK_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
