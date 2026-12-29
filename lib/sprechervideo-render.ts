import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type Image as CanvasImage,
} from "@napi-rs/canvas";
import {
  probeAudioDurationSec,
  runBuchvideoExportProcess,
} from "@/lib/buchvideo-render";
import {
  createFeatheredColorCanvas,
  drawSprechervideoSlide,
  getSprecherSlideDimensions,
  type SprecherCanvasContextLike,
  type SprecherCanvasImageLike,
  type SprecherSlideImageAssets,
} from "@/lib/sprechervideo-slide-renderer";
import { getSprechervideoAsset } from "@/lib/sprechervideo-storage";
import type {
  SprechervideoAspect,
  SprechervideoProjectDTO,
  SprechervideoSlideData,
  SprechervideoSlideNumber,
  SprechervideoVariantSpec,
} from "@/lib/sprechervideo-types";

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
const VIDEO_FPS = 30;
const VIDEO_FILTER_THREADS = 2;
const VIDEO_ENCODER_THREADS = 4;
const NARRATION_LEAD_MS = 200;
const NARRATION_HOLD_SEC = 1;
const TRANSITION_SEC = 1;

let fontsRegistered = false;
let cachedBaseAssets: Promise<{
  studioDesk: CanvasImage | null;
  micWave: CanvasImage | null;
  openBooks: CanvasImage | null;
  laptopBook: CanvasImage | null;
  headphonesBooks: CanvasImage | null;
}> | null = null;

function ensureFontsRegistered() {
  if (fontsRegistered) return;
  const fontsDir = path.join(process.cwd(), "public", "buchvideo-v6", "fonts");
  const jostPath = path.join(fontsDir, "Jost-Regular.ttf");
  const cinzelPath = path.join(fontsDir, "Cinzel-Regular.ttf");

  try {
    if (existsSync(jostPath)) {
      GlobalFonts.registerFromPath(jostPath, "BuchvideoJost");
    }
  } catch (err) {
    console.warn("[sprechervideo-render] Jost font registration failed:", err);
  }
  try {
    if (existsSync(cinzelPath)) {
      GlobalFonts.registerFromPath(cinzelPath, "BuchvideoCinzel");
    }
  } catch (err) {
    console.warn("[sprechervideo-render] Cinzel font registration failed:", err);
  }

  for (const file of ["CenturyGothic-Regular.ttf", "CenturyGothic-Bold.ttf"]) {
    const fontPath = path.join(fontsDir, file);
    if (!existsSync(fontPath)) continue;
    try {
      GlobalFonts.registerFromPath(fontPath, "Century Gothic");
    } catch (err) {
      console.warn(
        `[sprechervideo-render] Century Gothic konnte nicht geladen werden: ${file}`,
        err,
      );
    }
  }
  fontsRegistered = true;
}

async function safeLoadLocalImage(filePath: string): Promise<CanvasImage | null> {
  try {
    const buf = await fs.readFile(filePath);
    return await loadImage(buf);
  } catch (err) {
    console.warn(`[sprechervideo-render] Asset nicht ladbar (${filePath}):`, err);
    return null;
  }
}

async function getBaseAssets() {
  if (!cachedBaseAssets) {
    const assetsDir = path.join(process.cwd(), "public", "sprechervideo-v1");
    cachedBaseAssets = Promise.all([
      safeLoadLocalImage(path.join(assetsDir, "studio-desk.png")),
      safeLoadLocalImage(path.join(assetsDir, "mic-wave.png")),
      safeLoadLocalImage(path.join(assetsDir, "open-books.png")),
      safeLoadLocalImage(path.join(assetsDir, "laptop-book.png")),
      safeLoadLocalImage(path.join(assetsDir, "headphones-books.png")),
    ]).then(([studioDesk, micWave, openBooks, laptopBook, headphonesBooks]) => ({
      studioDesk,
      micWave,
      openBooks,
      laptopBook,
      headphonesBooks,
    }));
  }
  return cachedBaseAssets;
}

async function loadDataUrlImage(dataUrl?: string): Promise<CanvasImage | null> {
  if (!dataUrl?.startsWith("data:image/")) return null;
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex < 0) return null;
  try {
    return await loadImage(Buffer.from(dataUrl.slice(commaIndex + 1), "base64"));
  } catch (err) {
    console.warn(
      "[sprechervideo-render] Folienbild konnte nicht dekodiert werden:",
      err,
    );
    return null;
  }
}

export async function renderSprecherSlidePngBuffer(
  data: SprechervideoSlideData,
  slideNumber: SprechervideoSlideNumber,
  aspect: SprechervideoAspect,
  options?: { mode?: "preview" | "export" },
): Promise<{ buffer: Buffer; shortened: boolean }> {
  ensureFontsRegistered();
  const baseAssets = await getBaseAssets();

  const { width, height } = getSprecherSlideDimensions(aspect);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d") as unknown as SprecherCanvasContextLike;

  let portraitImg: SprecherCanvasImageLike | null = null;
  if (slideNumber === 1 && data.portraitImg) {
    const rawPortrait = await loadDataUrlImage(data.portraitImg);
    if (rawPortrait) {
      portraitImg = createFeatheredColorCanvas(
        rawPortrait,
        aspect === "16:9" ? 575 : 720,
        aspect === "16:9" ? 515 : 585,
        (w, h) => createCanvas(w, h),
        34,
      );
    }
  }

  const assets: SprecherSlideImageAssets = {
    ...baseAssets,
    portraitImg,
  };

  const shortened = drawSprechervideoSlide(
    ctx,
    data,
    slideNumber,
    aspect,
    assets,
    { mode: options?.mode ?? "export" },
  );
  return { buffer: canvas.toBuffer("image/png"), shortened };
}

function getAudioExt(fileName: string, mimeType?: string): string {
  const fromName = fileName.split(".").pop()?.toLowerCase();
  if (fromName && ["mp3", "wav", "m4a", "ogg", "aac"].includes(fromName)) {
    return fromName;
  }
  if (mimeType?.includes("wav")) return "wav";
  if (mimeType?.includes("mp4") || mimeType?.includes("m4a")) return "m4a";
  if (mimeType?.includes("ogg")) return "ogg";
  return "mp3";
}

async function getNarrationEndSec(audioPath: string): Promise<number> {
  const analysisPaddingSec = 0.2;
  const { stdout, stderr } = await execFileAsync(
    FFMPEG_BIN,
    [
      "-nostdin",
      "-hide_banner",
      "-nostats",
      "-progress",
      "pipe:1",
      "-i",
      audioPath,
      "-map",
      "0:a:0",
      "-af",
      `asetpts=PTS-STARTPTS,apad=pad_dur=${analysisPaddingSec},silencedetect=noise=-48dB:d=0.15`,
      "-f",
      "null",
      "-",
    ],
    { timeout: 45_000, maxBuffer: 16 * 1024 * 1024, killSignal: "SIGKILL" },
  );

  const endTimes = Array.from(stdout.matchAll(/^out_time_us=(\d+)\s*$/gm));
  const decodedEnd = Number(endTimes.at(-1)?.[1]) / 1_000_000;
  if (!Number.isFinite(decodedEnd)) {
    throw new Error("Die Dauer der Aufnahme konnte nicht ermittelt werden.");
  }

  const silenceEvents = Array.from(
    stderr.matchAll(
      /\[(?:Parsed_)?silencedetect(?:_\d+)? @ [^\]]+\] silence_(start|end): ([\d.]+)/g,
    ),
  );
  const [, startEvent, startValue] = silenceEvents.at(-2) ?? [];
  const [, endEvent, endValue] = silenceEvents.at(-1) ?? [];
  const audioEnd = Math.max(0, decodedEnd - analysisPaddingSec);
  return startEvent === "start" &&
    endEvent === "end" &&
    Math.abs(Number(endValue) - decodedEnd) < 0.02
    ? Math.min(audioEnd, Number(startValue))
    : audioEnd;
}

export async function renderSprechervideoVariant(
  project: Pick<SprechervideoProjectDTO, "id" | "slides" | "slideAudios">,
  variant: SprechervideoVariantSpec,
): Promise<{ buffer: Buffer; durationSec: number }> {
  const { width, height } = getSprecherSlideDimensions(variant.aspect);
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), `sprechervideo-${project.id}-${variant.key}-`),
  );

  try {
    const segments: {
      pngPath: string;
      audioPath?: string;
      narrationEndSec: number;
      holdDuration: number;
    }[] = [];

    for (let idx = 0; idx < variant.slides.length; idx++) {
      const slideNum = variant.slides[idx];
      const audioMeta = project.slideAudios[slideNum - 1];
      if (!audioMeta?.storageKey) {
        throw new Error(`Audio für Folie ${slideNum} fehlt.`);
      }

      const audioBytes = await getSprechervideoAsset(audioMeta.storageKey);
      if (!audioBytes || audioBytes.byteLength === 0) {
        throw new Error(
          `Audiodatei für Folie ${slideNum} konnte nicht geladen werden (${audioMeta.storageKey}).`,
        );
      }

      const ext = getAudioExt(audioMeta.fileName, audioMeta.mimeType);
      const audioPath = path.join(tmpDir, `slide_${slideNum}_${idx}.${ext}`);
      await fs.writeFile(audioPath, audioBytes);

      const narrationEndSec = await getNarrationEndSec(audioPath);
      const leadSec = narrationEndSec > 0 ? NARRATION_LEAD_MS / 1000 : 0;
      const holdDuration =
        Math.ceil(
          (narrationEndSec + leadSec + NARRATION_HOLD_SEC) * VIDEO_FPS,
        ) / VIDEO_FPS;

      const { buffer: pngBuf } = await renderSprecherSlidePngBuffer(
        project.slides,
        slideNum,
        variant.aspect,
        { mode: "export" },
      );
      const pngPath = path.join(tmpDir, `slide_${slideNum}_${idx}.png`);
      await fs.writeFile(pngPath, pngBuf);

      segments.push({ pngPath, audioPath, narrationEndSec, holdDuration });
    }

    if (segments.length === 0) {
      throw new Error("Keine Folien zum Rendern angegeben.");
    }

    const args: string[] = [
      "-y",
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-nostats",
      "-progress",
      "pipe:1",
      "-filter_complex_threads",
      String(VIDEO_FILTER_THREADS),
    ];
    const filterParts: string[] = [];
    const audioRefs: string[] = [];
    let videoMap = "[v0]";
    let totalDuration = 0;

    for (let i = 0; i < segments.length; i++) {
      const { pngPath, audioPath, narrationEndSec, holdDuration } = segments[i];
      const fadeIn = i > 0 ? TRANSITION_SEC : 0;
      const fadeOut = i < segments.length - 1 ? TRANSITION_SEC : 0;
      const audioDuration = (holdDuration + fadeOut).toFixed(6);
      const frameCount = Math.round(
        (holdDuration + fadeIn + fadeOut) * VIDEO_FPS,
      );
      args.push(
        "-threads:v",
        "1",
        "-framerate",
        String(VIDEO_FPS),
        "-i",
        pngPath,
      );
      const audioInput = `[${i * 2 + 1}:a]`;
      let narrationFilters = "";
      if (audioPath && narrationEndSec > 0) {
        args.push("-i", audioPath);
        narrationFilters = `atrim=duration=${narrationEndSec.toFixed(6)},asetpts=PTS-STARTPTS,adelay=${NARRATION_LEAD_MS}:all=1,`;
      } else {
        args.push(
          "-f",
          "lavfi",
          "-i",
          `anullsrc=r=48000:cl=stereo:d=${audioDuration}`,
        );
      }

      filterParts.push(
        `[${i * 2}:v]scale=${width}:${height},setsar=1,format=yuv444p,fps=${VIDEO_FPS}:start_time=0,tpad=stop_mode=clone:stop=${frameCount - 1}[v${i}]`,
      );
      filterParts.push(
        `${audioInput}${narrationFilters}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${audioDuration},atrim=duration=${audioDuration},asetpts=PTS-STARTPTS[a${i}]`,
      );
      audioRefs.push(`[a${i}]`);

      if (i > 0) {
        const offset = (totalDuration - fadeIn).toFixed(6);
        const blended = `[blend${i}]`;
        filterParts.push(
          `${videoMap}[v${i}]xfade=transition=fade:duration=${TRANSITION_SEC}:offset=${offset}${blended}`,
        );
        videoMap = blended;
      }
      totalDuration += holdDuration + fadeOut;
    }

    if (segments.length > 1) {
      filterParts.push(
        `${audioRefs.join("")}concat=n=${segments.length}:v=0:a=1[aout]`,
      );
    }

    const audioMap = segments.length > 1 ? "[aout]" : "[a0]";
    const outPath = path.join(tmpDir, "output.mp4");

    args.push(
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      videoMap,
      "-map",
      audioMap,
      "-c:v",
      "libx264",
      "-threads:v",
      String(VIDEO_ENCODER_THREADS),
      "-preset",
      "veryfast",
      "-tune",
      "stillimage",
      "-crf",
      "22",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-movflags",
      "+faststart+negative_cts_offsets",
      "-use_editlist",
      "0",
      outPath,
    );

    await runBuchvideoExportProcess(FFMPEG_BIN, args);

    const mp4Buf = await fs.readFile(outPath);
    const probedOut = await probeAudioDurationSec(outPath);
    return {
      buffer: mp4Buf,
      durationSec:
        probedOut > 0 ? probedOut : Math.round(totalDuration * 100) / 100,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
