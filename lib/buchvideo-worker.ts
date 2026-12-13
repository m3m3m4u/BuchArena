/**
 * Hintergrund-Worker für Buchvideo v6 MP4-Rendering.
 * Läuft über instrumentation.ts in der Node.js-Runtime.
 */

import { ObjectId } from "mongodb";
import {
  getBuchvideoProjectsCollection,
  getBuchvideoRenderJobsCollection,
  serializeBuchvideoProject,
  type BuchvideoProjectDoc,
  type BuchvideoRenderedVideoDoc,
} from "@/lib/buchvideo-db";
import { renderBuchvideoVariant } from "@/lib/buchvideo-render";
import { getMessageConversationsCollection, getMessagesCollection, isDuplicateKeyError } from "@/lib/mongodb";
import { invalidateUnreadCountCache } from "@/lib/messages-unread-cache";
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

async function queuePendingRenders() {
  const projects = await getBuchvideoProjectsCollection();
  const jobs = await getBuchvideoRenderJobsCollection();
  const pending = await projects.find({ pendingRender: { $exists: true } })
    .project<{ _id: ObjectId; pendingRender: NonNullable<BuchvideoProjectDoc["pendingRender"]> }>({ pendingRender: 1 })
    .limit(20).toArray();
  for (const project of pending) {
    const render = project.pendingRender;
    const now = new Date();
    try {
      await jobs.updateOne({ _id: render.id }, {
        $setOnInsert: {
          projectId: project._id, variants: render.variants, requestedBy: render.requestedBy,
          status: "queued", attempts: 0, createdAt: now, updatedAt: now,
        },
      }, { upsert: true });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    await projects.updateOne({ _id: project._id, "pendingRender.id": render.id }, {
      $unset: { pendingRender: "" },
    });
  }
}

async function notifyBuchvideoAuthor() {
  const projects = await getBuchvideoProjectsCollection();
  const now = new Date();
  const project = await projects.findOneAndUpdate({
    recordingsReceivedAt: { $exists: true },
    recordingsNotifiedAt: { $exists: false },
    $or: [{ recordingsNotifyAttemptAt: { $exists: false } }, { recordingsNotifyAttemptAt: { $lt: new Date(now.getTime() - 10 * 60_000) } }],
  }, { $set: { recordingsNotifyAttemptAt: now } }, { sort: { recordingsReceivedAt: 1 } });
  if (!project) return;

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://bucharena.org").replace(/\/+$/, "");
  const url = `${baseUrl}/social-media/buchvideo?projekt=${project._id.toHexString()}`;
  const senderUsername = "BuchArena";
  const recipientUsername = project.ownerUsername;
  const subject = `Die Aufnahmen für „${project.slides.buchtitel}“ sind da`;
  const body = `Alle vier Sprecheraufnahmen wurden hochgeladen. Du kannst sie anhören und später die fertigen Videos ansehen, herunterladen oder für BuchArena freigeben.\n\n${url}`;
  const messageId = project._id;
  const createdAt = project.recordingsReceivedAt ?? now;
  const messages = await getMessagesCollection();
  await messages.updateOne({ _id: messageId }, { $setOnInsert: {
    senderUsername, recipientUsername, subject, body, createdAt, threadId: messageId,
    read: false, deletedBySender: false, deletedByRecipient: false,
  } }, { upsert: true });

  const [userA, userB] = [senderUsername, recipientUsername].sort();
  const pair = { userA, userB };
  const conversations = await getMessageConversationsCollection();
  const messageFields = {
    latestMessageId: messageId, latestSender: senderUsername, latestRecipient: recipientUsername,
    latestSubject: subject, latestBody: body, latestCreatedAt: createdAt, updatedAt: createdAt,
    latestKooperationId: null, latestBookCoAuthorId: null,
  };
  try {
    await conversations.updateOne(pair, { $setOnInsert: { ...pair, ...messageFields, unreadForA: 0, unreadForB: 0 } }, { upsert: true });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
  const unread = userA === recipientUsername ? "unreadForA" : "unreadForB";
  const latestFields = Object.fromEntries(Object.entries(messageFields).map(([field, value]) => [
    field, { $cond: [{ $lte: ["$latestCreatedAt", createdAt] }, { $literal: value }, `$${field}`] },
  ]));
  // Record delivery and the unread increment together, so a worker retry never counts twice.
  await conversations.updateOne({ ...pair, buchvideoNoticeIds: { $ne: messageId } }, [{ $set: {
    ...latestFields,
    [unread]: { $add: [{ $ifNull: [`$${unread}`, 0] }, 1] },
    buchvideoNoticeIds: { $concatArrays: [{ $ifNull: ["$buchvideoNoticeIds", []] }, [messageId]] },
  } }]);
  invalidateUnreadCountCache(recipientUsername);
  await projects.updateOne({ _id: project._id }, { $set: { recordingsNotifiedAt: new Date() } });
}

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
    await queuePendingRenders();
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
  setTimeout(runBuchvideoWorkerTick, 50);
}

function runBuchvideoWorkerTick() {
  // Notify independently of FFmpeg so an unrelated long render doesn't hold up the inbox message.
  void notifyBuchvideoAuthor().catch((err) => console.error("[buchvideo-worker] Benachrichtigung:", err));
  void processBuchvideoQueue();
}

export function getPendingBuchvideoVideos(
  existing: BuchvideoRenderedVideoDoc[] | undefined,
  variants: BuchvideoVariantSpec[],
): BuchvideoRenderedVideoDoc[] {
  const videos = [...(existing ?? [])];
  for (const variant of variants) {
    const index = videos.findIndex((video) => video.variantKey === variant.key);
    const pending: BuchvideoRenderedVideoDoc = {
      ...videos[index],
      variantKey: variant.key, label: variant.label, aspect: variant.aspect, slides: variant.slides,
      status: "pending", error: undefined,
    };
    if (index >= 0) videos[index] = pending;
    else videos.push(pending);
  }
  return videos;
}

export async function enqueueBuchvideoRenderJob(
  projectId: string | ObjectId,
  variants: BuchvideoVariantSpec[],
  requestedBy: string,
): Promise<string | null> {
  const oid =
    typeof projectId === "string" ? new ObjectId(projectId) : projectId;
  const projectsCol = await getBuchvideoProjectsCollection();
  const proj = await projectsCol.findOne({ _id: oid });
  if (!proj) {
    throw new Error("Projekt nicht gefunden.");
  }
  if (proj.status === "audio_ready" || proj.status === "rendering" || proj.status === "published") return null;

  const now = new Date();
  const jobId = new ObjectId();
  const updated = await projectsCol.updateOne(
    { _id: oid, status: proj.status, updatedAt: proj.updatedAt },
    {
      $set: {
        renderedVideos: getPendingBuchvideoVideos(proj.renderedVideos, variants),
        pendingRender: { id: jobId, variants, requestedBy },
        status: "audio_ready",
        renderError: undefined,
        updatedAt: now,
      },
    },
  );
  if (!updated.modifiedCount) return null;

  triggerBuchvideoWorker();
  return jobId.toHexString();
}

export function startBuchvideoWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  setTimeout(runBuchvideoWorkerTick, INITIAL_DELAY_MS);

  const timer = setInterval(runBuchvideoWorkerTick, CHECK_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
