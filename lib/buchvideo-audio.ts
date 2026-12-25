import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { ObjectId } from "mongodb";
import { canManageBuchvideo, getBuchvideoSpeaker, isBuchvideoAdmin } from "@/lib/buchvideo-access";
import { getBuchvideoProjectsCollection, type BuchvideoProjectDoc, type BuchvideoSlideAudioDoc } from "@/lib/buchvideo-db";
import { probeAudioBufferDurationSec } from "@/lib/buchvideo-render";
import { BUCHVIDEO_STORAGE_PREFIX, deleteBuchvideoAsset, putBuchvideoAsset } from "@/lib/buchvideo-storage";
import { BUCHVIDEO_SPOKEN_SLIDES, getMissingBuchvideoAudioSlides, STANDARD_VIDEO_VARIANTS, type BuchvideoSpokenSlide } from "@/lib/buchvideo-types";
import { getPendingBuchvideoVideos, triggerBuchvideoWorker } from "@/lib/buchvideo-worker";

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_BUCHVIDEO_UPLOAD_BYTES = MAX_FILE_BYTES * BUCHVIDEO_SPOKEN_SLIDES.length + 1024 * 1024;
const AUDIO_TYPES: Readonly<Record<string, string>> = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", aac: "audio/aac" };

type Speaker = NonNullable<Awaited<ReturnType<typeof getBuchvideoSpeaker>>>;
export type BuchvideoRecording = { slide: BuchvideoSpokenSlide; file: File };

export class BuchvideoAudioError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export async function readBuchvideoUploadForm(request: Request, singleFile = false) {
  const maxBytes = singleFile ? MAX_FILE_BYTES + 1024 * 1024 : MAX_BUCHVIDEO_UPLOAD_BYTES;
  if (Number(request.headers.get("content-length")) > maxBytes) throw new BuchvideoAudioError("Der Upload ist zu groß (höchstens 30 MB pro Aufnahme).", 413);
  let bytes = 0;
  const stream = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) controller.error(new BuchvideoAudioError("Der Upload ist zu groß (höchstens 30 MB pro Aufnahme).", 413));
      else controller.enqueue(chunk);
    },
  }));
  try {
    return await new Response(stream, { headers: { "content-type": request.headers.get("content-type") || "" } }).formData();
  } catch (error) {
    if (error instanceof BuchvideoAudioError) throw error;
    throw new BuchvideoAudioError("Die Upload-Daten konnten nicht gelesen werden.");
  }
}

export function canUploadBuchvideoAudio(speaker: Speaker, project: BuchvideoProjectDoc) {
  if (project.status === "open_for_speaker") return !project.speakerUsername || project.speakerUsername === speaker.username;
  if (project.status === "speaker_claimed") return project.speakerUsername === speaker.username || isBuchvideoAdmin(speaker);
  if (["rendered", "render_error", "published"].includes(project.status)) {
    return project.speakerUsername === speaker.username || isBuchvideoAdmin(speaker);
  }
  return false;
}

export async function readBuchvideoBatch(form: FormData): Promise<BuchvideoRecording[]> {
  const zip = form.get("zip");
  if (zip instanceof File) {
    if (!zip.name.toLowerCase().endsWith(".zip") || zip.size > MAX_BUCHVIDEO_UPLOAD_BYTES) {
      throw new BuchvideoAudioError("Bitte lade ein ZIP-Archiv mit höchstens 120 MB hoch.");
    }
    let archive: JSZip;
    try { archive = await JSZip.loadAsync(await zip.arrayBuffer()); }
    catch { throw new BuchvideoAudioError("Das ZIP-Archiv konnte nicht gelesen werden."); }
    const files = Object.values(archive.files).filter((entry) => !entry.dir);
    const ordered = BUCHVIDEO_SPOKEN_SLIDES.map((slide) => files.filter((entry) =>
      entry.name.split("/").at(-1)?.toLowerCase() === `${slide}.mp3` &&
      (!entry.unsafeOriginalName || entry.unsafeOriginalName === entry.name),
    ));
    if (files.length !== BUCHVIDEO_SPOKEN_SLIDES.length || ordered.some((matches) => matches.length !== 1)) {
      throw new BuchvideoAudioError("Das ZIP muss genau die Dateien 1.mp3, 2.mp3, 3.mp3 und 4.mp3 enthalten.");
    }
    const recordings: BuchvideoRecording[] = [];
    for (const [index, [entry]] of ordered.entries()) {
      const slide = BUCHVIDEO_SPOKEN_SLIDES[index];
      const chunks: Buffer[] = [];
      let size = 0;
      const source = entry.nodeStream();
      try {
        for await (const chunk of new Readable().wrap(source)) {
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > MAX_FILE_BYTES) throw new BuchvideoAudioError(`Die Aufnahme für Folie ${slide} darf höchstens 30 MB groß sein.`);
          chunks.push(bytes);
        }
      } catch (error) {
        source.pause();
        if (error instanceof BuchvideoAudioError) throw error;
        throw new BuchvideoAudioError(`Die Datei ${slide}.mp3 konnte nicht aus dem ZIP gelesen werden.`);
      }
      recordings.push({ slide, file: new File([Uint8Array.from(Buffer.concat(chunks))], `${slide}.mp3`, { type: "audio/mpeg" }) });
    }
    return recordings;
  }

  return BUCHVIDEO_SPOKEN_SLIDES.map((slide) => {
    const file = form.get(`slide-${slide}`);
    if (!(file instanceof File)) throw new BuchvideoAudioError(`Bitte wähle für Folie ${slide} eine Audiodatei aus.`);
    return { slide, file };
  });
}

export async function saveBuchvideoRecordings(id: ObjectId, speaker: Speaker, readRecordings: () => Promise<BuchvideoRecording[]>) {
  const projects = await getBuchvideoProjectsCollection();
  const project = await projects.findOne({ _id: id });
  if (!project || project.status === "draft") throw new BuchvideoAudioError("Projekt nicht gefunden.", 404);
  if (!canUploadBuchvideoAudio(speaker, project)) throw new BuchvideoAudioError("Für dieses Projekt können gerade keine Aufnahmen hochgeladen werden.", 409);

  const recordings = await readRecordings();
  const prepared: { meta: BuchvideoSlideAudioDoc; bytes: Uint8Array<ArrayBuffer> }[] = [];
  const now = new Date();
  for (const { slide, file } of recordings) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!Object.hasOwn(AUDIO_TYPES, ext)) throw new BuchvideoAudioError(`Folie ${slide}: Erlaubt sind MP3, WAV, M4A, OGG und AAC.`);
    if (!file.size || file.size > MAX_FILE_BYTES) throw new BuchvideoAudioError(`Folie ${slide}: Die Audiodatei muss zwischen 1 Byte und 30 MB groß sein.`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const durationSec = await probeAudioBufferDurationSec(bytes, ext).catch((error: unknown) => {
      console.error("[buchvideo/audio] Audio-Prüfung fehlgeschlagen:", error);
      throw new BuchvideoAudioError("Der Server konnte die Aufnahme gerade nicht prüfen. Bitte versuche es später erneut.", 503);
    });
    if (durationSec <= 0) throw new BuchvideoAudioError(`Die Audiodatei für Folie ${slide} konnte nicht gelesen werden.`);
    const storageKey = `${BUCHVIDEO_STORAGE_PREFIX}${id.toHexString()}/audio/slide-${slide}_${randomUUID()}.${ext}`;
    prepared.push({ bytes, meta: {
      slideNumber: slide, storageKey, fileName: file.name, mimeType: AUDIO_TYPES[ext],
      sizeBytes: bytes.length, durationSec, uploadedBy: speaker.username, uploadedAt: now,
    } });
  }

  const stored: string[] = [];
  let committed = false;
  let updateAttempted = false;
  try {
    for (const { meta, bytes } of prepared) {
      stored.push(meta.storageKey);
      await putBuchvideoAsset(meta.storageKey, bytes, meta.mimeType);
    }
    // Re-read after preparing the files so independent single uploads can finish in parallel.
    for (let attempt = 0; attempt < 4; attempt++) {
      const latest = await projects.findOne({ _id: id });
      if (!latest || !canUploadBuchvideoAudio(speaker, latest)) break;
      const audio = [...(latest.slideAudios ?? [null, null, null, null, null])];
      const replaced: string[] = [];
      for (const { meta } of prepared) {
        const index = meta.slideNumber - 1;
        const previous = audio[index];
        if (previous?.storageKey) replaced.push(previous.storageKey);
        audio[index] = meta;
      }
      const complete = getMissingBuchvideoAudioSlides(BUCHVIDEO_SPOKEN_SLIDES, audio).length === 0;
      const renderId = complete ? new ObjectId() : undefined;
      const republishAfterRender = Boolean(latest.republishAfterRender || latest.status === "published");
      updateAttempted = true;
      const updated = await projects.findOneAndUpdate({
        _id: id, status: latest.status, speakerUsername: latest.speakerUsername ?? { $exists: false },
        updatedAt: latest.updatedAt, slideAudios: latest.slideAudios ?? { $exists: false },
      }, { $set: {
        slideAudios: audio, status: complete ? "audio_ready" : "speaker_claimed", updatedAt: new Date(),
        ...(republishAfterRender && { republishAfterRender: true }),
        ...(!latest.speakerUsername && { speakerUsername: speaker.username, speakerDisplayName: speaker.speakerName, claimedAt: now }),
        ...(renderId && {
          pendingRender: { id: renderId, variants: STANDARD_VIDEO_VARIANTS, requestedBy: speaker.username },
          renderedVideos: getPendingBuchvideoVideos(latest.renderedVideos, STANDARD_VIDEO_VARIANTS),
          recordingsReceivedAt: latest.recordingsReceivedAt ?? now,
        }),
      } }, { returnDocument: "after" });
      updateAttempted = false;
      if (!updated) continue;
      committed = true;
      if (renderId) triggerBuchvideoWorker();
      await Promise.allSettled(replaced.map(deleteBuchvideoAsset));
      return { project: updated, allRecordingsComplete: complete, renderJobId: renderId?.toHexString() ?? null };
    }
    throw new BuchvideoAudioError("Das Projekt wurde inzwischen geändert. Bitte versuche den Upload erneut.", 409);
  } finally {
    // A failed Mongo response might still have committed the update; don't delete referenced media.
    if (!committed && !updateAttempted) await Promise.allSettled(stored.map(deleteBuchvideoAsset));
  }
}

export async function removeBuchvideoRecording(id: ObjectId, speaker: Speaker, slide: BuchvideoSpokenSlide) {
  const projects = await getBuchvideoProjectsCollection();
  const project = await projects.findOne({ _id: id });
  if (!project || (!canManageBuchvideo(speaker, project) && project.speakerUsername !== speaker.username)) {
    throw new BuchvideoAudioError("Projekt nicht gefunden.", 404);
  }
  if (project.status !== "speaker_claimed" || !canUploadBuchvideoAudio(speaker, project)) {
    throw new BuchvideoAudioError("Nach dem Rendering können Aufnahmen ersetzt, aber nicht gelöscht werden.", 409);
  }
  const index = slide - 1;
  const audio = project.slideAudios?.[index];
  if (!audio) return project;
  const updated = await projects.findOneAndUpdate({
    _id: id, status: project.status, updatedAt: project.updatedAt,
    [`slideAudios.${index}.storageKey`]: audio.storageKey,
  }, { $set: { [`slideAudios.${index}`]: null, status: "speaker_claimed", updatedAt: new Date() } }, { returnDocument: "after" });
  if (!updated) throw new BuchvideoAudioError("Das Projekt wurde inzwischen geändert.", 409);
  await Promise.allSettled([deleteBuchvideoAsset(audio.storageKey)]);
  return updated;
}
