import { execFile } from "node:child_process";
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
  drawBuchvideoSlide,
  getSlideDimensions,
  type CanvasContextLike,
  type SlideImageAssets,
} from "@/lib/buchvideo-slide-renderer";
import { getBuchvideoAsset } from "@/lib/buchvideo-storage";
import type {
  BuchvideoAspect,
  BuchvideoProjectDTO,
  BuchvideoSlideData,
  BuchvideoSlideNumber,
  BuchvideoVariantSpec,
} from "@/lib/buchvideo-types";

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE_BIN = process.env.FFPROBE_PATH || "ffprobe";

let fontsRegistered = false;
let cachedBaseAssets: Promise<{
  bgSlide1: CanvasImage | null;
  bgContent: CanvasImage | null;
  logo: CanvasImage | null;
}> | null = null;

function ensureFontsRegistered() {
  if (fontsRegistered) return;
  const fontsDir = path.join(process.cwd(), "public", "buchvideo-v6", "fonts");
  const cinzelPath = path.join(fontsDir, "Cinzel-Regular.ttf");
  const jostPath = path.join(fontsDir, "Jost-Regular.ttf");

  try {
    GlobalFonts.registerFromPath(cinzelPath, "BuchvideoCinzel");
  } catch (err) {
    console.warn("[buchvideo-render] Cinzel font registration failed:", err);
  }
  try {
    GlobalFonts.registerFromPath(jostPath, "BuchvideoJost");
  } catch (err) {
    console.warn("[buchvideo-render] Jost font registration failed:", err);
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

async function loadCoverImage(coverImg?: string): Promise<CanvasImage | null> {
  if (!coverImg) return null;
  try {
    if (coverImg.startsWith("data:image/")) {
      const commaIdx = coverImg.indexOf(",");
      if (commaIdx < 0) return null;
      const b64 = coverImg.slice(commaIdx + 1);
      const buf = Buffer.from(b64, "base64");
      return await loadImage(buf);
    }
    return null;
  } catch (err) {
    console.warn("[buchvideo-render] Cover konnte nicht dekodiert werden:", err);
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
  const coverImg = slideNumber === 1 ? await loadCoverImage(data.coverImg) : null;

  const { width, height } = getSlideDimensions(aspect);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d") as unknown as CanvasContextLike;

  const assets: SlideImageAssets = {
    bgSlide1: baseAssets.bgSlide1,
    bgContent: baseAssets.bgContent,
    logo: baseAssets.logo,
    coverImg,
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
    return await probeAudioDurationSec(filePath);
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
      audioPath: string;
      segDur: number;
    }[] = [];

    let totalDuration = 0;

    for (let idx = 0; idx < variant.slides.length; idx++) {
      const slideNum = variant.slides[idx];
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
      const audioPath = path.join(tmpDir, `slide_${slideNum}_${idx}.${ext}`);
      await fs.writeFile(audioPath, audioBytes);

      const probed = await probeAudioDurationSec(audioPath);
      const audioDur = probed > 0 ? probed : Math.max(1, audioMeta.durationSec || 3);
      const segDur = Math.max(2, audioDur + 0.6);

      const pngBuf = await renderSlidePngBuffer(
        project.slides,
        slideNum,
        variant.aspect,
      );
      const pngPath = path.join(tmpDir, `slide_${slideNum}_${idx}.png`);
      await fs.writeFile(pngPath, pngBuf);

      segments.push({ pngPath, audioPath, segDur });
      totalDuration += segDur;
    }

    if (segments.length === 0) {
      throw new Error("Keine Folien zum Rendern angegeben.");
    }

    const args: string[] = ["-y"];
    for (const seg of segments) {
      args.push(
        "-loop",
        "1",
        "-framerate",
        "30",
        "-t",
        seg.segDur.toFixed(3),
        "-i",
        seg.pngPath,
        "-i",
        seg.audioPath,
      );
    }

    const filterParts: string[] = [];
    const concatRefs: string[] = [];

    for (let i = 0; i < segments.length; i++) {
      const vIdx = i * 2;
      const aIdx = i * 2 + 1;
      const dur = segments[i].segDur;
      const fadeOutStart = Math.max(0.3, dur - 0.3).toFixed(3);

      filterParts.push(
        `[${vIdx}:v]scale=${width}:${height},setsar=1,format=yuv420p,fade=t=in:st=0:d=0.3,fade=t=out:st=${fadeOutStart}:d=0.3,setpts=PTS-STARTPTS[v${i}]`,
      );
      filterParts.push(
        `[${aIdx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=200|200,apad=pad_dur=1,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`,
      );
      concatRefs.push(`[v${i}][a${i}]`);
    }

    if (segments.length > 1) {
      filterParts.push(
        `${concatRefs.join("")}concat=n=${segments.length}:v=1:a=1[vout][aout]`,
      );
    }

    const vMap = segments.length > 1 ? "[vout]" : "[v0]";
    const aMap = segments.length > 1 ? "[aout]" : "[a0]";
    const outPath = path.join(tmpDir, "output.mp4");

    args.push(
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      vMap,
      "-map",
      aMap,
      "-c:v",
      "libx264",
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
      "+faststart",
      outPath,
    );

    await execFileAsync(FFMPEG_BIN, args, {
      timeout: 5 * 60_000,
      maxBuffer: 10 * 1024 * 1024,
    });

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
