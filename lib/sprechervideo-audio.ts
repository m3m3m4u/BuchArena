import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { ObjectId } from "mongodb";
import { probeAudioBufferDurationSec } from "@/lib/buchvideo-render";
import {
  canManageSprechervideo,
  getSprechervideoSpeaker,
  isSprechervideoAdmin,
} from "@/lib/sprechervideo-access";
import {
  getSprechervideoProjectsCollection,
  type SprechervideoProjectDoc,
  type SprechervideoSlideAudioDoc,
} from "@/lib/sprechervideo-db";
import {
  deleteSprechervideoAsset,
  putSprechervideoAsset,
  SPRECHERVIDEO_STORAGE_PREFIX,
} from "@/lib/sprechervideo-storage";
import {
  getMissingSprechervideoAudioSlides,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  STANDARD_SPRECHERVIDEO_VARIANTS,
  type SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";
import {
  getPendingSprechervideoVideos,
  triggerSprechervideoWorker,
} from "@/lib/sprechervideo-worker";

const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_BATCH_UPLOAD_BYTES =
  MAX_FILE_BYTES * SPRECHERVIDEO_SPOKEN_SLIDES.length + 1024 * 1024;
const AUDIO_TYPES: Readonly<Record<string, string>> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  aac: "audio/aac",
};

type Speaker = NonNullable<Awaited<ReturnType<typeof getSprechervideoSpeaker>>>;
export type SprechervideoRecording = {
  slide: SprechervideoSlideNumber;
  file: File;
};

export class SprechervideoAudioError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export async function readSprechervideoUploadForm(
  request: Request,
  singleFile = false,
) {
  const maxBytes = singleFile
    ? MAX_FILE_BYTES + 1024 * 1024
    : MAX_BATCH_UPLOAD_BYTES;
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new SprechervideoAudioError(
      "Der Upload ist zu groß (höchstens 30 MB pro Aufnahme).",
      413,
    );
  }
  let bytes = 0;
  const stream = request.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > maxBytes) {
          controller.error(
            new SprechervideoAudioError(
              "Der Upload ist zu groß (höchstens 30 MB pro Aufnahme).",
              413,
            ),
          );
        } else {
          controller.enqueue(chunk);
        }
      },
    }),
  );
  try {
    return await new Response(stream, {
      headers: { "content-type": request.headers.get("content-type") || "" },
    }).formData();
  } catch (error) {
    if (error instanceof SprechervideoAudioError) throw error;
    throw new SprechervideoAudioError(
      "Die Upload-Daten konnten nicht gelesen werden.",
    );
  }
}

export function canUploadSprechervideoAudio(
  speaker: Speaker,
  project: SprechervideoProjectDoc,
) {
  if (project.status === "open_for_speaker") {
    return !project.speakerUsername || project.speakerUsername === speaker.username;
  }
  if (project.status === "speaker_claimed") {
    return (
      project.speakerUsername === speaker.username ||
      isSprechervideoAdmin(speaker)
    );
  }
  if (["rendered", "render_error", "published"].includes(project.status)) {
    return (
      project.speakerUsername === speaker.username ||
      isSprechervideoAdmin(speaker)
    );
  }
  return false;
}

export async function readSprechervideoBatch(
  form: FormData,
): Promise<SprechervideoRecording[]> {
  const zip = form.get("zip");
  if (zip instanceof File) {
    if (
      !zip.name.toLowerCase().endsWith(".zip") ||
      zip.size > MAX_BATCH_UPLOAD_BYTES
    ) {
      throw new SprechervideoAudioError(
        "Bitte lade ein ZIP-Archiv mit höchstens 150 MB hoch.",
      );
    }
    let archive: JSZip;
    try {
      archive = await JSZip.loadAsync(await zip.arrayBuffer());
    } catch {
      throw new SprechervideoAudioError(
        "Das ZIP-Archiv konnte nicht gelesen werden.",
      );
    }
    const files = Object.values(archive.files).filter((entry) => !entry.dir);
    const ordered = SPRECHERVIDEO_SPOKEN_SLIDES.map((slide) =>
      files.filter((entry) => {
        if (entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name) {
          return false;
        }
        const base = entry.name.split("/").at(-1)?.toLowerCase() ?? "";
        const m = base.match(/^([1-5])\.(mp3|wav|m4a|ogg|aac)$/);
        return Boolean(m && Number(m[1]) === slide);
      }),
    );
    if (
      files.length !== SPRECHERVIDEO_SPOKEN_SLIDES.length ||
      ordered.some((matches) => matches.length !== 1)
    ) {
      throw new SprechervideoAudioError(
        "Das ZIP muss genau die Dateien 1–5 (mp3, wav, m4a, ogg oder aac) enthalten.",
      );
    }

    const recordings: SprechervideoRecording[] = [];
    for (const [index, [entry]] of ordered.entries()) {
      const slide = SPRECHERVIDEO_SPOKEN_SLIDES[index];
      const base = entry.name.split("/").at(-1)!.toLowerCase();
      const ext = base.split(".").pop()!;
      const chunks: Buffer[] = [];
      let size = 0;
      const source = entry.nodeStream();
      try {
        for await (const chunk of new Readable().wrap(source)) {
          const bytes = Buffer.from(chunk);
          size += bytes.length;
          if (size > MAX_FILE_BYTES) {
            throw new SprechervideoAudioError(
              `Die Aufnahme für Folie ${slide} darf höchstens 30 MB groß sein.`,
            );
          }
          chunks.push(bytes);
        }
      } catch (error) {
        source.pause();
        if (error instanceof SprechervideoAudioError) throw error;
        throw new SprechervideoAudioError(
          `Die Datei für Folie ${slide} konnte nicht aus dem ZIP gelesen werden.`,
        );
      }
      recordings.push({
        slide,
        file: new File([Uint8Array.from(Buffer.concat(chunks))], base, {
          type: AUDIO_TYPES[ext] ?? "audio/mpeg",
        }),
      });
    }
    return recordings;
  }

  return SPRECHERVIDEO_SPOKEN_SLIDES.map((slide) => {
    const file = form.get(`slide-${slide}`);
    if (!(file instanceof File) || !file.size) {
      throw new SprechervideoAudioError(
        `Bitte wähle für Folie ${slide} eine Audiodatei aus.`,
      );
    }
    return { slide, file };
  });
}

export async function saveSprechervideoRecordings(
  id: ObjectId,
  speaker: Speaker,
  readRecordings: () => Promise<SprechervideoRecording[]>,
) {
  const projects = await getSprechervideoProjectsCollection();
  const project = await projects.findOne({ _id: id });
  if (!project || project.status === "draft") {
    throw new SprechervideoAudioError("Projekt nicht gefunden.", 404);
  }
  if (!canUploadSprechervideoAudio(speaker, project)) {
    throw new SprechervideoAudioError(
      "Für dieses Projekt können gerade keine Aufnahmen hochgeladen werden.",
      409,
    );
  }

  const recordings = await readRecordings();
  const prepared: {
    meta: SprechervideoSlideAudioDoc;
    bytes: Uint8Array<ArrayBuffer>;
  }[] = [];
  const now = new Date();
  for (const { slide, file } of recordings) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!Object.hasOwn(AUDIO_TYPES, ext)) {
      throw new SprechervideoAudioError(
        `Folie ${slide}: Erlaubt sind MP3, WAV, M4A, OGG und AAC.`,
      );
    }
    if (!file.size || file.size > MAX_FILE_BYTES) {
      throw new SprechervideoAudioError(
        `Folie ${slide}: Die Audiodatei muss zwischen 1 Byte und 30 MB groß sein.`,
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const durationSec = await probeAudioBufferDurationSec(bytes, ext).catch(
      (error: unknown) => {
        console.error("[sprechervideo/audio] Audio-Prüfung fehlgeschlagen:", error);
        throw new SprechervideoAudioError(
          "Der Server konnte die Aufnahme gerade nicht prüfen. Bitte versuche es später erneut.",
          503,
        );
      },
    );
    if (durationSec <= 0) {
      throw new SprechervideoAudioError(
        `Die Audiodatei für Folie ${slide} konnte nicht gelesen werden.`,
      );
    }
    const storageKey = `${SPRECHERVIDEO_STORAGE_PREFIX}${id.toHexString()}/audio/slide-${slide}_${randomUUID()}.${ext}`;
    prepared.push({
      bytes,
      meta: {
        slideNumber: slide,
        storageKey,
        fileName: file.name,
        mimeType: AUDIO_TYPES[ext],
        sizeBytes: bytes.length,
        durationSec,
        uploadedBy: speaker.username,
        uploadedAt: now,
      },
    });
  }

  const stored: string[] = [];
  let committed = false;
  let updateAttempted = false;
  try {
    for (const { meta, bytes } of prepared) {
      stored.push(meta.storageKey);
      await putSprechervideoAsset(meta.storageKey, bytes, meta.mimeType);
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      const latest = await projects.findOne({ _id: id });
      if (!latest || !canUploadSprechervideoAudio(speaker, latest)) break;
      const audio: (SprechervideoSlideAudioDoc | null)[] = Array.from(
        { length: 5 },
        (_, i) => latest.slideAudios?.[i] ?? null,
      );
      const replaced: string[] = [];
      for (const { meta } of prepared) {
        const index = meta.slideNumber - 1;
        const previous = audio[index];
        if (previous?.storageKey) replaced.push(previous.storageKey);
        audio[index] = meta;
      }

      const complete =
        getMissingSprechervideoAudioSlides(SPRECHERVIDEO_SPOKEN_SLIDES, audio)
          .length === 0;
      const renderId = complete ? new ObjectId() : undefined;
      const republishAfterRender = Boolean(
        latest.republishAfterRender || latest.status === "published",
      );

      updateAttempted = true;
      const updated = await projects.findOneAndUpdate(
        {
          _id: id,
          status: latest.status,
          speakerUsername: latest.speakerUsername ?? { $exists: false },
          updatedAt: latest.updatedAt,
          slideAudios: latest.slideAudios ?? { $exists: false },
        },
        {
          $set: {
            slideAudios: audio,
            status: complete ? "audio_ready" : "speaker_claimed",
            updatedAt: new Date(
              Math.max(Date.now(), latest.updatedAt.getTime() + 1),
            ),
            ...(republishAfterRender && { republishAfterRender: true }),
            ...(!latest.speakerUsername && {
              speakerUsername: speaker.username,
              speakerDisplayName: speaker.speakerName,
              claimedAt: now,
            }),
            ...(renderId && {
              pendingRender: {
                id: renderId,
                variants: STANDARD_SPRECHERVIDEO_VARIANTS,
                requestedBy: speaker.username,
              },
              renderedVideos: getPendingSprechervideoVideos(
                latest.renderedVideos,
                STANDARD_SPRECHERVIDEO_VARIANTS,
              ),
              recordingsReceivedAt: latest.recordingsReceivedAt ?? now,
              renderError: undefined,
            }),
          },
        },
        { returnDocument: "after" },
      );
      updateAttempted = false;
      if (!updated) continue;
      committed = true;
      if (renderId) triggerSprechervideoWorker();
      await Promise.allSettled(replaced.map(deleteSprechervideoAsset));
      return {
        project: updated,
        allRecordingsComplete: complete,
        renderJobId: renderId?.toHexString() ?? null,
      };
    }
    throw new SprechervideoAudioError(
      "Das Projekt wurde inzwischen geändert. Bitte versuche den Upload erneut.",
      409,
    );
  } finally {
    if (!committed && !updateAttempted) {
      await Promise.allSettled(stored.map(deleteSprechervideoAsset));
    }
  }
}

export async function removeSprechervideoRecording(
  id: ObjectId,
  speaker: Speaker,
  slide: SprechervideoSlideNumber,
) {
  const projects = await getSprechervideoProjectsCollection();
  const project = await projects.findOne({ _id: id });
  if (
    !project ||
    (!canManageSprechervideo(speaker, project) &&
      project.speakerUsername !== speaker.username)
  ) {
    throw new SprechervideoAudioError("Projekt nicht gefunden.", 404);
  }
  if (
    project.status !== "speaker_claimed" ||
    !canUploadSprechervideoAudio(speaker, project)
  ) {
    throw new SprechervideoAudioError(
      "Nach dem Rendering können Aufnahmen ersetzt, aber nicht gelöscht werden.",
      409,
    );
  }
  const index = slide - 1;
  const audio = project.slideAudios?.[index];
  if (!audio) return project;
  const updated = await projects.findOneAndUpdate(
    {
      _id: id,
      status: project.status,
      updatedAt: project.updatedAt,
      [`slideAudios.${index}.storageKey`]: audio.storageKey,
    },
    {
      $set: {
        [`slideAudios.${index}`]: null,
        status: "speaker_claimed",
        updatedAt: new Date(Math.max(Date.now(), project.updatedAt.getTime() + 1)),
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new SprechervideoAudioError(
      "Das Projekt wurde inzwischen geändert.",
      409,
    );
  }
  await Promise.allSettled([deleteSprechervideoAsset(audio.storageKey)]);
  return updated;
}
