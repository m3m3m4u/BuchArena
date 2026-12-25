import { getDatabase } from "@/lib/mongodb";
import { ObjectId, type Collection, type WithId } from "mongodb";
import { BUCHVIDEO_SPOKEN_SLIDES } from "@/lib/buchvideo-types";
import type {
  BuchvideoAspect,
  BuchvideoCaption,
  BuchvideoProjectDTO,
  BuchvideoProjectStatus,
  BuchvideoRenderJobStatus,
  BuchvideoRenderedVideo,
  BuchvideoSlideAudio,
  BuchvideoSlideData,
  BuchvideoSlideNumber,
  BuchvideoVariantSpec,
} from "@/lib/buchvideo-types";

export interface BuchvideoSlideAudioDoc {
  slideNumber: BuchvideoSlideNumber;
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  uploadedBy: string;
  uploadedAt: Date;
}

export interface BuchvideoRenderedVideoDoc {
  variantKey: string;
  label: string;
  aspect: BuchvideoAspect;
  slides: BuchvideoSlideNumber[];
  status: BuchvideoRenderedVideo["status"];
  storageKey?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  error?: string;
  renderedAt?: Date;
}

export interface BuchvideoCaptionDoc {
  text: string;
  provider: BuchvideoCaption["provider"];
  aiConnected: boolean;
  promptPreview?: string;
  generatedAt?: Date;
  updatedAt?: Date;
}

export interface BuchvideoProjectDoc {
  _id?: ObjectId;
  ownerUsername: string;
  authorInstagram?: string;
  status: BuchvideoProjectStatus;
  slides: BuchvideoSlideData;
  speakerTexts: [string, string, string, string, string];
  speakerUsername?: string;
  speakerDisplayName?: string;
  claimedAt?: Date;
  slideAudios: (BuchvideoSlideAudioDoc | null)[];
  renderedVideos: BuchvideoRenderedVideoDoc[];
  pendingRender?: { id: ObjectId; variants: BuchvideoVariantSpec[]; requestedBy: string };
  republishAfterRender?: boolean;
  recordingsReceivedAt?: Date;
  recordingsNotifiedAt?: Date;
  recordingsNotifyAttemptAt?: Date;
  arenaReleasedAt?: Date;
  caption?: BuchvideoCaptionDoc;
  notes?: string;
  renderError?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BuchvideoRenderJobDoc {
  _id?: ObjectId;
  projectId: ObjectId;
  variants: BuchvideoVariantSpec[];
  requestedBy: string;
  status: BuchvideoRenderJobStatus;
  attempts: number;
  error?: string;
  startedAt?: Date;
  finishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export async function getBuchvideoProjectsCollection(): Promise<
  Collection<BuchvideoProjectDoc>
> {
  const db = await getDatabase();
  return db.collection<BuchvideoProjectDoc>("buchvideo_projects");
}

export async function getBuchvideoRenderJobsCollection(): Promise<
  Collection<BuchvideoRenderJobDoc>
> {
  const db = await getDatabase();
  return db.collection<BuchvideoRenderJobDoc>("buchvideo_render_jobs");
}

export function parseBuchvideoObjectId(id: string): ObjectId | null {
  if (!ObjectId.isValid(id)) return null;
  const oid = new ObjectId(id);
  return oid.toHexString() === id ? oid : null;
}

function serializeSlideAudio(
  audio: BuchvideoSlideAudioDoc | null | undefined,
): BuchvideoSlideAudio | null {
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
  vid: BuchvideoRenderedVideoDoc,
): BuchvideoRenderedVideo {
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

export function serializeBuchvideoProject(
  doc: WithId<BuchvideoProjectDoc>,
): BuchvideoProjectDTO {
  const audios = Array.isArray(doc.slideAudios) ? doc.slideAudios : [];
  const normalizedAudios = [
    ...BUCHVIDEO_SPOKEN_SLIDES.map((slide) => serializeSlideAudio(audios[slide - 1])),
    null,
  ];

  const texts = Array.isArray(doc.speakerTexts) ? doc.speakerTexts : [];
  const normalizedTexts: [string, string, string, string, string] = [
    String(texts[0] ?? ""),
    String(texts[1] ?? ""),
    String(texts[2] ?? ""),
    String(texts[3] ?? ""),
    "",
  ];

  return {
    id: doc._id.toHexString(),
    ownerUsername: doc.ownerUsername,
    authorInstagram: doc.authorInstagram,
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
    caption: doc.caption
      ? {
          text: doc.caption.text,
          provider: doc.caption.provider,
          aiConnected: doc.caption.aiConnected,
          promptPreview: doc.caption.promptPreview,
          generatedAt: doc.caption.generatedAt
            ? doc.caption.generatedAt.toISOString()
            : undefined,
          updatedAt: doc.caption.updatedAt
            ? doc.caption.updatedAt.toISOString()
            : undefined,
        }
      : undefined,
    notes: doc.notes,
    renderError: doc.renderError,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
