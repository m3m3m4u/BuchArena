import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type Image as CanvasImage,
} from "@napi-rs/canvas";
import {
  drawBuchvideoSlide,
  getSlideDimensions,
  type CanvasContextLike,
  type SlideImageAssets,
} from "@/lib/buchvideo-slide-renderer";
import { getBuchvideoAsset } from "@/lib/buchvideo-storage";
import {
  hasBuchvideoNarration,
  type BuchvideoAspect,
  type BuchvideoProjectDTO,
  type BuchvideoSlideData,
  type BuchvideoSlideNumber,
  type BuchvideoVariantSpec,
} from "@/lib/buchvideo-types";

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE_BIN = process.env.FFPROBE_PATH || "ffprobe";
const VIDEO_FPS = 30;
const VIDEO_FILTER_THREADS = 2;
const VIDEO_ENCODER_THREADS = 4;
const VIDEO_IDLE_TIMEOUT_MS = 5 * 60_000;
const NARRATION_LEAD_MS = 200;
const NARRATION_HOLD_SEC = 1;
const TRANSITION_SEC = 1;
const SILENT_SLIDE_DURATION_SEC = 5;

let fontsRegistered = false;
let cachedBaseAssets: Promise<{
  bgSlide1: CanvasImage | null;
  bgContent: CanvasImage | null;
  logo: CanvasImage | null;
}> | null = null;

function ensureFontsRegistered() {
  if (fontsRegistered) return;
  const fontsDir = path.join(process.cwd(), "public", "buchvideo-v6", "fonts");
  const jostPath = path.join(fontsDir, "Jost-Regular.ttf");

  try {
    GlobalFonts.registerFromPath(jostPath, "BuchvideoJost");
  } catch (err) {
    console.warn("[buchvideo-render] Jost font registration failed:", err);
  }

  for (const file of ["CenturyGothic-Regular.ttf", "CenturyGothic-Bold.ttf"]) {
    const fontPath = path.join(fontsDir, file);
    if (!existsSync(fontPath)) continue;
    try {
      if (!GlobalFonts.registerFromPath(fontPath, "Century Gothic")) {
        console.warn(`[buchvideo-render] Century Gothic konnte nicht geladen werden: ${file}`);
      }
    } catch (err) {
      console.warn(`[buchvideo-render] Century Gothic konnte nicht geladen werden: ${file}`, err);
    }
  }
  fontsRegistered = true;
}

async function safeLoadLocalImage(filePath: string): Promise<CanvasImage | null> {
  try {
    const buf = await fs.readFile(filePath);
    return await loadImage(buf);
  } catch (err) {
    console.warn(`[buchvideo-render] Asset nicht ladbar (${filePath}):`, err);
    return null;
  }
}

async function getBaseAssets() {
  if (!cachedBaseAssets) {
    const assetsDir = path.join(process.cwd(), "public", "buchvideo-v6");
    cachedBaseAssets = Promise.all([
      safeLoadLocalImage(path.join(assetsDir, "bg-slide1.png")),
      safeLoadLocalImage(path.join(assetsDir, "bg-content.png")),
      safeLoadLocalImage(path.join(assetsDir, "logo.png")),
    ]).then(([bgSlide1, bgContent, logo]) => ({ bgSlide1, bgContent, logo }));
  }
  return cachedBaseAssets;
}

async function loadSlideImage(dataUrl?: string): Promise<CanvasImage | null> {
  if (!dataUrl?.startsWith("data:image/")) return null;
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex < 0) return null;
  try {
    return await loadImage(Buffer.from(dataUrl.slice(commaIndex + 1), "base64"));
  } catch (err) {
    console.warn("[buchvideo-render] Folienbild konnte nicht dekodiert werden:", err);
    return null;
  }
}

export async function renderSlidePngBuffer(
  data: BuchvideoSlideData,
  slideNumber: BuchvideoSlideNumber,
  aspect: BuchvideoAspect,
): Promise<Buffer> {
  ensureFontsRegistered();
  const baseAssets = await getBaseAssets();

  const { width, height } = getSlideDimensions(aspect);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d") as unknown as CanvasContextLike;

  const assets: SlideImageAssets = {
    bgSlide1: baseAssets.bgSlide1,
    bgContent: baseAssets.bgContent,
    logo: baseAssets.logo,
    coverImg: slideNumber === 1 ? await loadSlideImage(data.coverImg) : null,
    autorImg: slideNumber === 4 ? await loadSlideImage(data.autorImg) : null,
  };

  drawBuchvideoSlide(ctx, data, slideNumber, aspect, assets);
  return canvas.toBuffer("image/png");
}

export async function probeAudioDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { timeout: 15_000 },
    );
    const parsed = Number.parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed * 100) / 100;
    }
  } catch (err) {
    console.warn("[buchvideo-render] ffprobe Fehler:", err);
  }
  return 0;
}

export async function probeAudioBufferDurationSec(
  bytes: Uint8Array,
  ext = "mp3",
): Promise<number> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "buchvideo-probe-"));
  const filePath = path.join(tmpDir, `audio.${ext.replace(/[^a-z0-9]/gi, "") || "mp3"}`);
  try {
    await fs.writeFile(filePath, bytes);
    const { stdout } = await execFileAsync(FFPROBE_BIN, [
      "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=codec_type:format=duration", "-of", "json", filePath,
    ], { timeout: 15_000 });
    const result = JSON.parse(stdout) as { streams?: { codec_type?: string }[]; format?: { duration?: string } };
    const duration = Number(result.format?.duration);
    return result.streams?.some((stream) => stream.codec_type === "audio") && Number.isFinite(duration) && duration > 0
      ? Math.max(0.01, Math.round(duration * 100) / 100) : 0;
  } catch (error) {
    // ffprobe exits with code 1 for unreadable input. Startup errors and
    // timeouts must not be reported as a problem with the uploaded file.
    if (error instanceof Error && "code" in error && error.code === 1) return 0;
    throw error;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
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
  // Appending a short silent tail also detects a pause shorter than the silence window at EOF.
  const analysisPaddingSec = 0.2;
  const { stdout, stderr } = await execFileAsync(
    FFMPEG_BIN,
    [
      "-nostdin", "-hide_banner", "-nostats", "-progress", "pipe:1",
      "-i", audioPath, "-map", "0:a:0", "-af",
      `asetpts=PTS-STARTPTS,apad=pad_dur=${analysisPaddingSec},silencedetect=noise=-48dB:d=0.15`,
      "-f", "null", "-",
    ],
    { timeout: 45_000, maxBuffer: 16 * 1024 * 1024, killSignal: "SIGKILL" },
  );

  const endTimes = Array.from(stdout.matchAll(/^out_time_us=(\d+)\s*$/gm));
  const decodedEnd = Number(endTimes.at(-1)?.[1]) / 1_000_000;
  if (!Number.isFinite(decodedEnd)) {
    throw new Error("Die Dauer der Aufnahme konnte nicht ermittelt werden.");
  }

  const silenceEvents = Array.from(stderr.matchAll(
    /\[(?:Parsed_)?silencedetect(?:_\d+)? @ [^\]]+\] silence_(start|end): ([\d.]+)/g,
  ));
  const [, startEvent, startValue] = silenceEvents.at(-2) ?? [];
  const [, endEvent, endValue] = silenceEvents.at(-1) ?? [];
  const audioEnd = Math.max(0, decodedEnd - analysisPaddingSec);
  // Ignore pauses during the narration; only trim a silent interval extending to EOF.
  return startEvent === "start" && endEvent === "end" && Math.abs(Number(endValue) - decodedEnd) < 0.02
    ? Math.min(audioEnd, Number(startValue))
    : audioEnd;
}

export async function runBuchvideoExportProcess(
  executable: string,
  args: string[],
  idleTimeoutMs = VIDEO_IDLE_TIMEOUT_MS,
): Promise<void> {
  const startedAt = Date.now();
  const child = spawn(executable, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  const progress = createInterface({ input: child.stdout });
  let lastFrame = 0;
  let timedOut = false;
  let stderr = "";

  // Long reels may take more than five minutes. Stop when no frames are being encoded or hard cap (20 min) is hit.
  const maxTotalMs = Math.max(idleTimeoutMs, 20 * 60_000);
  const idleTimer = setTimeout(() => { timedOut = child.kill("SIGKILL"); }, idleTimeoutMs);
  const totalTimer = setTimeout(() => { timedOut = child.kill("SIGKILL"); }, maxTotalMs);
  progress.on("line", (line) => {
    if (!line.startsWith("frame=")) return;
    const frame = Number(line.slice("frame=".length));
    if (Number.isSafeInteger(frame) && frame > lastFrame) {
      lastFrame = frame;
      idleTimer.refresh();
    }
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-4096);
  });

  try {
    const [code, signal] = await once(child, "close").catch((error: NodeJS.ErrnoException) => {
      throw new Error(`MP4-Export fehlgeschlagen: FFmpeg konnte nicht gestartet werden (${error.code ?? "unbekannter Fehler"}).`, { cause: error });
    }) as [number | null, NodeJS.Signals | null];
    if (code === 0 && !timedOut) return;

    const stats = `${lastFrame} Bilder in ${Math.round((Date.now() - startedAt) / 1000)} Sekunden`;
    let detail = `FFmpeg-Status: ${signal ?? code ?? "unbekannt"} (${stats}).`;
    if (timedOut) {
      detail = `FFmpeg hat seit ${Math.ceil(idleTimeoutMs / 1000)} Sekunden kein neues Bild verarbeitet (${stats}).`;
    } else if (code === 255) {
      detail = `FFmpeg wurde unterbrochen (Status 255, ${stats}).`;
    }
    throw new Error(`MP4-Export fehlgeschlagen: ${detail}${stderr.trim() ? `\n${stderr.trim()}` : ""}`);
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(totalTimer);
    progress.close();
  }
}

export async function renderBuchvideoVariant(
  project: Pick<BuchvideoProjectDTO, "id" | "slides" | "slideAudios">,
  variant: BuchvideoVariantSpec,
): Promise<{ buffer: Buffer; durationSec: number }> {
  const { width, height } = getSlideDimensions(variant.aspect);
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), `buchvideo-${project.id}-${variant.key}-`),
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
      let audioPath: string | undefined;
      let narrationEndSec = 0;
      let holdDuration = SILENT_SLIDE_DURATION_SEC;
      if (hasBuchvideoNarration(slideNum)) {
        const audioMeta = project.slideAudios[slideNum - 1];
        if (!audioMeta) {
          throw new Error(`Audio für Folie ${slideNum} fehlt.`);
        }

        const audioBytes = await getBuchvideoAsset(audioMeta.storageKey);
        if (!audioBytes || audioBytes.byteLength === 0) {
          throw new Error(
            `Audiodatei für Folie ${slideNum} konnte nicht geladen werden (${audioMeta.storageKey}).`,
          );
        }

        const ext = getAudioExt(audioMeta.fileName, audioMeta.mimeType);
        audioPath = path.join(tmpDir, `slide_${slideNum}_${idx}.${ext}`);
        await fs.writeFile(audioPath, audioBytes);

        narrationEndSec = await getNarrationEndSec(audioPath);
        const leadSec = narrationEndSec > 0 ? NARRATION_LEAD_MS / 1000 : 0;
        // Round up to a frame boundary so the hold is never shorter than one second.
        holdDuration = Math.ceil((narrationEndSec + leadSec + NARRATION_HOLD_SEC) * VIDEO_FPS) / VIDEO_FPS;
      }

      const pngBuf = await renderSlidePngBuffer(
        project.slides,
        slideNum,
        variant.aspect,
      );
      const pngPath = path.join(tmpDir, `slide_${slideNum}_${idx}.png`);
      await fs.writeFile(pngPath, pngBuf);

      segments.push({ pngPath, audioPath, narrationEndSec, holdDuration });
    }

    if (segments.length === 0) {
      throw new Error("Keine Folien zum Rendern angegeben.");
    }

    const args: string[] = [
      "-y", "-nostdin", "-hide_banner", "-loglevel", "error",
      "-nostats", "-progress", "pipe:1",
      "-filter_complex_threads", String(VIDEO_FILTER_THREADS),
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
      const frameCount = Math.round((holdDuration + fadeIn + fadeOut) * VIDEO_FPS);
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
        args.push("-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${audioDuration}`);
      }

      // Set the rate and time base in the graph: tpad uses them for clone timestamps,
      // and xfade rejects inputs without a constant rate. Decode and scale the PNG only once.
      filterParts.push(
        `[${i * 2}:v]scale=${width}:${height},setsar=1,format=yuv444p,fps=${VIDEO_FPS}:start_time=0,tpad=stop_mode=clone:stop=${frameCount - 1}[v${i}]`,
      );
      filterParts.push(
        `${audioInput}${narrationFilters}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${audioDuration},atrim=duration=${audioDuration},asetpts=PTS-STARTPTS[a${i}]`,
      );
      audioRefs.push(`[a${i}]`);

      if (i > 0) {
        // Audio stays silent until the preceding transition is over.
        const offset = (totalDuration - fadeIn).toFixed(6);
        const blended = `[blend${i}]`;
        filterParts.push(`${videoMap}[v${i}]xfade=transition=fade:duration=${TRANSITION_SEC}:offset=${offset}${blended}`);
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
      durationSec: probedOut > 0 ? probedOut : Math.round(totalDuration * 100) / 100,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
