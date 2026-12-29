/**
 * Hintergrund-Worker für Sprechervideo MP4-Rendering & Benachrichtigungen.
 * Läuft über instrumentation.ts in der Node.js-Runtime.
 */

import { ObjectId } from "mongodb";
import { deliverBuchvideoMessage } from "@/lib/buchvideo-notifications";
import { isDuplicateKeyError } from "@/lib/mongodb";
import {
  getSprechervideoProjectsCollection,
  getSprechervideoRenderJobsCollection,
  serializeSprechervideoProject,
  type SprechervideoProjectDoc,
  type SprechervideoRenderedVideoDoc,
} from "@/lib/sprechervideo-db";
import { renderSprechervideoVariant } from "@/lib/sprechervideo-render";
import {
  deleteSprechervideoAsset,
  putSprechervideoAsset,
  SPRECHERVIDEO_STORAGE_PREFIX,
} from "@/lib/sprechervideo-storage";
import {
  getSprechervideoFileName,
  type SprechervideoVariantSpec,
} from "@/lib/sprechervideo-types";

const CHECK_INTERVAL_MS = 15_000;
const INITIAL_DELAY_MS = 12_000;
const JOB_HEARTBEAT_MS = 60_000;
const STALE_PROCESSING_MS = 15 * 60 * 1000;

let workerStarted = false;
let tickRunning = false;

export function getSprechervideoReviewUrl(projectId: string) {
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "https://bucharena.org"
  ).replace(/\/+$/, "");
  return `${baseUrl}/social-media/sprechervideo?projekt=${projectId}`;
}

async function queuePendingRenders() {
  const projects = await getSprechervideoProjectsCollection();
  const jobs = await getSprechervideoRenderJobsCollection();
  const pending = await projects
    .find({ pendingRender: { $exists: true } })
    .project<{
      _id: ObjectId;
      pendingRender: NonNullable<SprechervideoProjectDoc["pendingRender"]>;
    }>({ pendingRender: 1 })
    .limit(20)
    .toArray();
  for (const project of pending) {
    const render = project.pendingRender;
    const now = new Date();
    try {
      await jobs.updateOne(
        { _id: render.id },
        {
          $setOnInsert: {
            projectId: project._id,
            variants: render.variants,
            requestedBy: render.requestedBy,
            status: "queued",
            attempts: 0,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    await projects.updateOne(
      { _id: project._id, "pendingRender.id": render.id },
      { $unset: { pendingRender: "" } },
    );
  }
}

async function notifySprechervideoOwner() {
  const projects = await getSprechervideoProjectsCollection();
  const now = new Date();
  const project = await projects.findOneAndUpdate(
    {
      recordingsReceivedAt: { $exists: true },
      recordingsNotifiedAt: { $exists: false },
      $or: [
        { recordingsNotifyAttemptAt: { $exists: false } },
        {
          recordingsNotifyAttemptAt: {
            $lt: new Date(now.getTime() - 10 * 60_000),
          },
        },
      ],
    },
    { $set: { recordingsNotifyAttemptAt: now } },
    { sort: { recordingsReceivedAt: 1 } },
  );
  if (!project) return;

  const url = getSprechervideoReviewUrl(project._id.toHexString());
  await deliverBuchvideoMessage({
    messageId: project._id,
    createdAt: project.recordingsReceivedAt ?? now,
    senderUsername: "BuchArena",
    recipientUsername: project.ownerUsername,
    subject: `Die Aufnahmen für „${project.slides.sprecherName}“ sind da`,
    body: `Alle fünf Sprecheraufnahmen wurden hochgeladen. Du kannst sie anhören und später die fertigen Videos ansehen, herunterladen oder für BuchArena freigeben.\n\n${url}`,
  });
  await projects.updateOne(
    { _id: project._id },
    { $set: { recordingsNotifiedAt: new Date() } },
  );
}

async function processSingleRenderJob(
  jobId: ObjectId,
  jobAttempts: number,
): Promise<void> {
  const jobsCol = await getSprechervideoRenderJobsCollection();
  const projectsCol = await getSprechervideoProjectsCollection();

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

  const projectDto = serializeSprechervideoProject(projectDoc);
  const projectIdHex = projectDto.id;

  await projectsCol.updateOne(
    { _id: projectDoc._id },
    {
      $set: {
        status: "rendering",
        renderError: undefined,
        updatedAt: new Date(),
      },
    },
  );

  let anyFailed = false;
  const errors: string[] = [];

  for (const variant of job.variants) {
    try {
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

      const currentProj = await projectsCol.findOne({ _id: projectDoc._id });
      const prevEntry = currentProj?.renderedVideos?.find(
        (v) => v.variantKey === variant.key,
      );
      const oldStorageKey = prevEntry?.storageKey;

      const { buffer, durationSec } = await renderSprechervideoVariant(
        projectDto,
        variant,
      );

      const fileName = getSprechervideoFileName(
        projectDto.slides.sprecherName,
        variant,
      );
      const storageKey = `${SPRECHERVIDEO_STORAGE_PREFIX}${projectIdHex}/videos/${variant.key}_${Date.now()}.mp4`;
      await putSprechervideoAsset(storageKey, buffer, "video/mp4");

      if (oldStorageKey && oldStorageKey !== storageKey) {
        await deleteSprechervideoAsset(oldStorageKey);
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
        `[sprechervideo-worker] Render-Fehler für ${projectIdHex} / ${variant.key}:`,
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
    { _id: jobId, attempts: jobAttempts },
    {
      $set: {
        status: anyFailed ? "failed" : "done",
        error: errors.length > 0 ? errors.join(" | ").slice(0, 1000) : undefined,
        finishedAt,
        updatedAt: finishedAt,
      },
    },
  );

  const stillOwner = await jobsCol.findOne(
    { _id: jobId, attempts: jobAttempts },
    { projection: { _id: 1 } },
  );
  if (!stillOwner) return;

  const latestProj = await projectsCol.findOne({ _id: projectDoc._id });
  if (latestProj) {
    const nextStatus = anyFailed
      ? "render_error"
      : latestProj.republishAfterRender || latestProj.status === "published"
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

export async function processSprechervideoQueue(): Promise<void> {
  if (tickRunning) return;
  tickRunning = true;

  try {
    await queuePendingRenders();
    const jobsCol = await getSprechervideoRenderJobsCollection();
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_PROCESSING_MS);

    const MAX_RENDER_ATTEMPTS = 5;
    await jobsCol.updateMany(
      {
        status: "processing",
        updatedAt: { $lt: staleThreshold },
        attempts: { $gte: MAX_RENDER_ATTEMPTS },
      },
      {
        $set: {
          status: "failed",
          error: `Maximale Anzahl an Render-Versuchen (${MAX_RENDER_ATTEMPTS}) erreicht.`,
          finishedAt: now,
          updatedAt: now,
        },
      },
    );

    await jobsCol.updateMany(
      {
        status: "processing",
        updatedAt: { $lt: staleThreshold },
        $or: [
          { attempts: { $lt: MAX_RENDER_ATTEMPTS } },
          { attempts: { $exists: false } },
        ],
      },
      { $set: { status: "queued", updatedAt: now } },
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
      const { _id, attempts } = nextJob;
      const heartbeat = setInterval(() => {
        void jobsCol
          .updateOne(
            { _id, attempts, status: "processing" },
            { $currentDate: { updatedAt: true } },
          )
          .catch((err) =>
            console.error(
              `[sprechervideo-worker] Render-Heartbeat für ${_id}:`,
              err,
            ),
          );
      }, JOB_HEARTBEAT_MS);
      try {
        await processSingleRenderJob(_id, attempts ?? 1);
      } finally {
        clearInterval(heartbeat);
      }
      const moreQueued = await jobsCol.countDocuments({ status: "queued" });
      if (moreQueued > 0) {
        setTimeout(() => {
          void processSprechervideoQueue();
        }, 250);
      }
    }
  } catch (err) {
    console.error("[sprechervideo-worker] Queue-Fehler:", err);
  } finally {
    tickRunning = false;
  }
}

function runSprechervideoWorkerTick() {
  void notifySprechervideoOwner().catch((err) =>
    console.error("[sprechervideo-worker] Benachrichtigung:", err),
  );
  void processSprechervideoQueue();
}

export function triggerSprechervideoWorker(): void {
  setTimeout(runSprechervideoWorkerTick, 50);
}

export function getPendingSprechervideoVideos(
  existing: SprechervideoRenderedVideoDoc[] | undefined,
  variants: SprechervideoVariantSpec[],
): SprechervideoRenderedVideoDoc[] {
  const videos = [...(existing ?? [])];
  for (const variant of variants) {
    const index = videos.findIndex((video) => video.variantKey === variant.key);
    const pending: SprechervideoRenderedVideoDoc = {
      ...videos[index],
      variantKey: variant.key,
      label: variant.label,
      aspect: variant.aspect,
      slides: variant.slides,
      status: "pending",
      error: undefined,
    };
    if (index >= 0) videos[index] = pending;
    else videos.push(pending);
  }
  return videos;
}

export async function enqueueSprechervideoRenderJob(
  projectId: string | ObjectId,
  variants: SprechervideoVariantSpec[],
  requestedBy: string,
): Promise<string | null> {
  const oid =
    typeof projectId === "string" ? new ObjectId(projectId) : projectId;
  const projectsCol = await getSprechervideoProjectsCollection();
  const proj = await projectsCol.findOne({ _id: oid });
  if (!proj) {
    throw new Error("Projekt nicht gefunden.");
  }
  if (
    proj.status === "audio_ready" ||
    proj.status === "rendering" ||
    proj.status === "published"
  ) {
    return null;
  }

  const now = new Date();
  const jobId = new ObjectId();
  const updated = await projectsCol.updateOne(
    { _id: oid, status: proj.status, updatedAt: proj.updatedAt },
    {
      $set: {
        renderedVideos: getPendingSprechervideoVideos(
          proj.renderedVideos,
          variants,
        ),
        pendingRender: { id: jobId, variants, requestedBy },
        status: "audio_ready",
        renderError: undefined,
        updatedAt: now,
      },
    },
  );
  if (!updated.modifiedCount) return null;

  triggerSprechervideoWorker();
  return jobId.toHexString();
}

export function startSprechervideoWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  setTimeout(runSprechervideoWorkerTick, INITIAL_DELAY_MS);

  const timer = setInterval(runSprechervideoWorkerTick, CHECK_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
