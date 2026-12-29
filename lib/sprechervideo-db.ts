import { getDatabase } from "@/lib/mongodb";
import { ObjectId, type Collection, type WithId } from "mongodb";
import {
  SPRECHERVIDEO_SLIDE_NUMBERS,
  type SprechervideoAspect,
  type SprechervideoProjectDTO,
  type SprechervideoProjectStatus,
  type SprechervideoRenderJobStatus,
  type SprechervideoRenderedVideo,
  type SprechervideoSlideAudio,
  type SprechervideoSlideData,
  type SprechervideoSlideNumber,
  type SprechervideoVariantSpec,
} from "@/lib/sprechervideo-types";

export interface SprechervideoSlideAudioDoc {
  slideNumber: SprechervideoSlideNumber;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  uploadedBy: string;
  uploadedAt: Date;
}

export interface SprechervideoRenderedVideoDoc {
  variantKey: string;
  label: string;
  aspect: SprechervideoAspect;
  slides: SprechervideoSlideNumber[];
  status: SprechervideoRenderedVideo["status"];
  storageKey?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  error?: string;
  renderedAt?: Date;
}

export interface SprechervideoProjectDoc {
  _id?: ObjectId;
  ownerUsername: string;
  status: SprechervideoProjectStatus;
  slides: SprechervideoSlideData;
  speakerTexts: [string, string, string, string, string];
  speakerUsername?: string;
  speakerDisplayName?: string;
  claimedAt?: Date;
  slideAudios: (SprechervideoSlideAudioDoc | null)[];
  renderedVideos: SprechervideoRenderedVideoDoc[];
  pendingRender?: {
    id: ObjectId;
    variants: SprechervideoVariantSpec[];
    requestedBy: string;
  };
  republishAfterRender?: boolean;
  recordingsReceivedAt?: Date;
  recordingsNotifiedAt?: Date;
  recordingsNotifyAttemptAt?: Date;
  arenaReleasedAt?: Date;
  notes?: string;
  renderError?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SprechervideoRenderJobDoc {
  _id?: ObjectId;
  projectId: ObjectId;
  variants: SprechervideoVariantSpec[];
  requestedBy: string;
  status: SprechervideoRenderJobStatus;
  attempts: number;
  error?: string;
  startedAt?: Date;
  finishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export async function getSprechervideoProjectsCollection(): Promise<
  Collection<SprechervideoProjectDoc>
> {
  const db = await getDatabase();
  return db.collection<SprechervideoProjectDoc>("sprechervideo_projects");
}

export async function getSprechervideoRenderJobsCollection(): Promise<
  Collection<SprechervideoRenderJobDoc>
> {
  const db = await getDatabase();
  return db.collection<SprechervideoRenderJobDoc>("sprechervideo_render_jobs");
}

export function parseSprechervideoObjectId(id: string): ObjectId | null {
  if (!ObjectId.isValid(id)) return null;
  const oid = new ObjectId(id);
  return oid.toHexString() === id ? oid : null;
}

function serializeSlideAudio(
  audio: SprechervideoSlideAudioDoc | null | undefined,
): SprechervideoSlideAudio | null {
  if (!audio) return null;
  return {
    slideNumber: audio.slideNumber,
    storageKey: audio.storageKey,
    fileName: audio.fileName,
    mimeType: audio.mimeType,
    sizeBytes: audio.sizeBytes,
    durationSec: audio.durationSec,
    uploadedBy: audio.uploadedBy,
    uploadedAt:
      audio.uploadedAt instanceof Date
        ? audio.uploadedAt.toISOString()
        : String(audio.uploadedAt),
  };
}

function serializeRenderedVideo(
  vid: SprechervideoRenderedVideoDoc,
): SprechervideoRenderedVideo {
  return {
    variantKey: vid.variantKey,
    label: vid.label,
    aspect: vid.aspect,
    slides: vid.slides,
    status: vid.status,
    storageKey: vid.storageKey,
    fileName: vid.fileName,
    sizeBytes: vid.sizeBytes,
    durationSec: vid.durationSec,
    error: vid.error,
    renderedAt:
      vid.renderedAt instanceof Date
        ? vid.renderedAt.toISOString()
        : vid.renderedAt
          ? String(vid.renderedAt)
          : undefined,
  };
}

export function serializeSprechervideoProject(
  doc: WithId<SprechervideoProjectDoc>,
): SprechervideoProjectDTO {
  const audios = Array.isArray(doc.slideAudios) ? doc.slideAudios : [];
  const normalizedAudios = SPRECHERVIDEO_SLIDE_NUMBERS.map((slide) =>
    serializeSlideAudio(audios[slide - 1]),
  );

  const texts = Array.isArray(doc.speakerTexts) ? doc.speakerTexts : [];
  const normalizedTexts: [string, string, string, string, string] = [
    String(texts[0] ?? ""),
    String(texts[1] ?? ""),
    String(texts[2] ?? ""),
    String(texts[3] ?? ""),
    String(texts[4] ?? ""),
  ];

  return {
    id: doc._id.toHexString(),
    ownerUsername: doc.ownerUsername,
    status: doc.status,
    slides: doc.slides,
    speakerTexts: normalizedTexts,
    speakerUsername: doc.speakerUsername,
    speakerDisplayName: doc.speakerDisplayName,
    claimedAt: doc.claimedAt ? doc.claimedAt.toISOString() : undefined,
    slideAudios: normalizedAudios,
    renderedVideos: Array.isArray(doc.renderedVideos)
      ? doc.renderedVideos.map(serializeRenderedVideo)
      : [],
    arenaReleasedAt: doc.arenaReleasedAt?.toISOString(),
    notes: doc.notes,
    renderError: doc.renderError,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
