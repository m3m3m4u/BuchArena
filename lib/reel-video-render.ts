import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ObjectId } from "mongodb";
import {
  createCanvas,
  GlobalFonts,
  loadImage,
  type Canvas as NodeCanvas,
  type Image as CanvasImage,
} from "@napi-rs/canvas";
import {
  probeAudioDurationSec,
  runBuchvideoExportProcess,
} from "@/lib/buchvideo-render";
import { getDatabase } from "@/lib/mongodb";
import { getWebdavClient, getWebdavUploadDir } from "@/lib/webdav-storage";
import {
  createFeatheredGrayscaleCanvas,
  drawReelSlide,
  REEL_HEIGHT,
  REEL_WIDTH,
  type ReelCanvasContextLike,
  type ReelImageAssets,
} from "@/lib/reel-slide-renderer";
import type { ReelSlideData, ReelSlideNumber } from "@/lib/reel-types";

const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
const VIDEO_FPS = 30;
const VIDEO_FILTER_THREADS = 2;
const VIDEO_ENCODER_THREADS = 4;

// Slide timings matching Kurzvideo2.pptx: total duration = 12.0s
// Slide 1 visible 0..3.2s + 0.8s fade -> Slide 2 visible 3.2..7.6s + 0.8s fade -> Slide 3 visible 7.6..12.0s
const SLIDE_1_HOLD_SEC = 3.2;
const SLIDE_2_HOLD_SEC = 3.6;
const SLIDE_3_HOLD_SEC = 3.6;
const TRANSITION_SEC = 0.8;
export const REEL_TOTAL_DURATION_SEC =
  SLIDE_1_HOLD_SEC + TRANSITION_SEC + SLIDE_2_HOLD_SEC + TRANSITION_SEC + SLIDE_3_HOLD_SEC; // 12.0

let fontsRegistered = false;
let cachedBaseAssets: Promise<{
  bulletBook: CanvasImage | null;
  decorOpenBook: CanvasImage | null;
  decorBookStack: CanvasImage | null;
  decorBookLaptop: CanvasImage | null;
}> | null = null;

function ensureReelFontsRegistered() {
  if (fontsRegistered) return;
  const fontsDir = path.join(process.cwd(), "public", "buchvideo-v6", "fonts");

  for (const [file, family] of [
    ["Jost-Regular.ttf", "BuchvideoJost"],
    ["Cinzel-Regular.ttf", "BuchvideoCinzel"],
    ["CenturyGothic-Regular.ttf", "Century Gothic"],
    ["CenturyGothic-Bold.ttf", "Century Gothic"],
  ] as const) {
    const fontPath = path.join(fontsDir, file);
    if (!existsSync(fontPath)) continue;
    try {
      GlobalFonts.registerFromPath(fontPath, family);
    } catch (err) {
      console.warn(`[reel-video-render] Font ${file} konnte nicht geladen werden:`, err);
    }
  }
  fontsRegistered = true;
}

async function safeLoadLocalImage(filePath: string): Promise<CanvasImage | null> {
  try {
    const buf = await fs.readFile(filePath);
    return await loadImage(buf);
  } catch (err) {
    console.warn(`[reel-video-render] Asset nicht ladbar (${filePath}):`, err);
    return null;
  }
}

async function getBaseAssets() {
  if (!cachedBaseAssets) {
    const assetsDir = path.join(process.cwd(), "public", "reel-v2");
    cachedBaseAssets = Promise.all([
      safeLoadLocalImage(path.join(assetsDir, "bullet-book.png")),
      safeLoadLocalImage(path.join(assetsDir, "decor-openbook.png")),
      safeLoadLocalImage(path.join(assetsDir, "decor-bookstack.png")),
      safeLoadLocalImage(path.join(assetsDir, "decor-booklaptop.png")),
    ]).then(([bulletBook, decorOpenBook, decorBookStack, decorBookLaptop]) => ({
      bulletBook,
      decorOpenBook,
      decorBookStack,
      decorBookLaptop,
    }));
  }
  return cachedBaseAssets;
}

async function loadImageFromSrc(src?: string): Promise<CanvasImage | null> {
  if (!src) return null;
  try {
    if (src.startsWith("data:image/")) {
      const commaIndex = src.indexOf(",");
      if (commaIndex < 0) return null;
      return await loadImage(Buffer.from(src.slice(commaIndex + 1), "base64"));
    }
    if (src.startsWith("/api/profile/image")) {
      const remotePath = new URL(src, "http://localhost").searchParams.get("path") ?? "";
      if (!remotePath || remotePath.includes("..") || remotePath.includes("\\")) return null;
      const normalized = remotePath.startsWith("/") ? remotePath : `/${remotePath}`;
      const uploadDir = (process.env.WEBDAV_UPLOAD_DIR || "bucharena").replace(/^\/+|\/+$/g, "");
      if (!normalized.startsWith(`/${uploadDir}/`)) return null;
      const client = getWebdavClient();
      const data = await client.getFileContents(normalized);
      return await loadImage(Buffer.from(data as ArrayBuffer));
    }
    return null;
  } catch (err) {
    console.warn("[reel-video-render] Folienbild konnte nicht dekodiert werden:", err);
    return null;
  }
}

export async function renderReelSlidePngBuffer(
  data: ReelSlideData,
  slideNumber: ReelSlideNumber,
): Promise<Buffer> {
  ensureReelFontsRegistered();
  const base = await getBaseAssets();
  const canvas = createCanvas(REEL_WIDTH, REEL_HEIGHT);
  const ctx = canvas.getContext("2d") as unknown as ReelCanvasContextLike;

  let coverImg: CanvasImage | null = null;
  let autorImg: NodeCanvas | null = null;

  if (slideNumber === 1 && data.coverImg) {
    coverImg = await loadImageFromSrc(data.coverImg);
  }
  if (slideNumber === 3 && data.autorImg) {
    const rawAutor = await loadImageFromSrc(data.autorImg);
    if (rawAutor) {
      autorImg = createFeatheredGrayscaleCanvas(
        rawAutor,
        680,
        (w, h) => createCanvas(w, h),
        28,
      );
    }
  }

  const assets: ReelImageAssets = {
    ...base,
    coverImg,
    autorImg,
  };

  drawReelSlide(ctx, data, slideNumber, assets, { mode: "export" });
  return canvas.toBuffer("image/png");
}

function getAudioExtension(fileName?: string): string {
  const ext = fileName?.split(".").pop()?.toLowerCase() ?? "";
  if (["mp3", "wav", "m4a", "ogg", "aac"].includes(ext)) return ext;
  return "mp3";
}

export async function resolveReelMusicBytes(
  musikTrackId?: string | null,
): Promise<{ bytes: Buffer; ext: string }> {
  if (musikTrackId && ObjectId.isValid(musikTrackId)) {
    try {
      const db = await getDatabase();
      const track = await db
        .collection<{ fileUrl?: string; fileName?: string }>("musik_tracks")
        .findOne({ _id: new ObjectId(musikTrackId) });

      if (track?.fileUrl) {
        const parsed = new URL(track.fileUrl, "http://localhost");
        const remotePath = parsed.searchParams.get("path") ?? "";
        const uploadDir = getWebdavUploadDir();
        const allowedPrefix = `/${uploadDir}/musik/`;
        const normalized = remotePath.replace(/\\/g, "/");
        if (normalized.startsWith(allowedPrefix) && !normalized.includes("..")) {
          const client = getWebdavClient();
          const content = (await client.getFileContents(remotePath, {
            format: "binary",
          })) as Buffer;
          if (content && content.length > 0) {
            return {
              bytes: Buffer.from(content),
              ext: getAudioExtension(track.fileName || normalized),
            };
          }
        }
      }
    } catch (err) {
      console.warn(
        `[reel-video-render] Musik-Track ${musikTrackId} nicht ladbar, nutze Standardmusik:`,
        err,
      );
    }
  }

  const defaultPath = path.join(
    process.cwd(),
    "public",
    "reel-v2",
    "default-music.mp3",
  );
  const bytes = await fs.readFile(defaultPath);
  return { bytes, ext: "mp3" };
}

export async function renderReelMp4(
  data: ReelSlideData,
  options?: { musikTrackId?: string | null; musicPathOverride?: string },
): Promise<{ buffer: Buffer; durationSec: number }> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "reel-v2-"));
  try {
    const slidePaths: string[] = [];
    for (const slideNumber of [1, 2, 3] as const) {
      const pngBuf = await renderReelSlidePngBuffer(data, slideNumber);
      const pngPath = path.join(tmpDir, `slide_${slideNumber}.png`);
      await fs.writeFile(pngPath, pngBuf);
      slidePaths.push(pngPath);
    }

    let musicPath = options?.musicPathOverride;
    if (!musicPath) {
      const { bytes, ext } = await resolveReelMusicBytes(options?.musikTrackId);
      musicPath = path.join(tmpDir, `music.${ext}`);
      await fs.writeFile(musicPath, bytes);
    }

    // Durations per clip (each slide includes its fade-in/out overlap so total = 12.0s)
    const s1Frames = Math.round((SLIDE_1_HOLD_SEC + TRANSITION_SEC) * VIDEO_FPS); // 4.0s
    const s2Frames = Math.round((TRANSITION_SEC + SLIDE_2_HOLD_SEC + TRANSITION_SEC) * VIDEO_FPS); // 5.2s
    const s3Frames = Math.round((TRANSITION_SEC + SLIDE_3_HOLD_SEC) * VIDEO_FPS); // 4.4s
    const offset1 = SLIDE_1_HOLD_SEC.toFixed(6); // 3.2
    const offset2 = (SLIDE_1_HOLD_SEC + TRANSITION_SEC + SLIDE_2_HOLD_SEC).toFixed(6); // 7.6
    const totalDur = REEL_TOTAL_DURATION_SEC.toFixed(6);
    const fadeStart = Math.max(0, REEL_TOTAL_DURATION_SEC - 1).toFixed(6);

    const filterComplex = [
      `[0:v]scale=${REEL_WIDTH}:${REEL_HEIGHT},setsar=1,format=yuv444p,fps=${VIDEO_FPS}:start_time=0,tpad=stop_mode=clone:stop=${s1Frames - 1}[v0]`,
      `[1:v]scale=${REEL_WIDTH}:${REEL_HEIGHT},setsar=1,format=yuv444p,fps=${VIDEO_FPS}:start_time=0,tpad=stop_mode=clone:stop=${s2Frames - 1}[v1]`,
      `[2:v]scale=${REEL_WIDTH}:${REEL_HEIGHT},setsar=1,format=yuv444p,fps=${VIDEO_FPS}:start_time=0,tpad=stop_mode=clone:stop=${s3Frames - 1}[v2]`,
      `[v0][v1]xfade=transition=fade:duration=${TRANSITION_SEC}:offset=${offset1}[b1]`,
      `[b1][v2]xfade=transition=fade:duration=${TRANSITION_SEC}:offset=${offset2}[vout]`,
      `[3:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${totalDur},asetpts=PTS-STARTPTS,afade=t=out:st=${fadeStart}:d=1[aout]`,
    ].join(";");

    const outPath = path.join(tmpDir, "reel.mp4");
    const args = [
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
      "-threads:v",
      "1",
      "-framerate",
      String(VIDEO_FPS),
      "-i",
      slidePaths[0],
      "-threads:v",
      "1",
      "-framerate",
      String(VIDEO_FPS),
      "-i",
      slidePaths[1],
      "-threads:v",
      "1",
      "-framerate",
      String(VIDEO_FPS),
      "-i",
      slidePaths[2],
      "-stream_loop",
      "-1",
      "-i",
      musicPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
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
    ];

    await runBuchvideoExportProcess(FFMPEG_BIN, args);

    const mp4Buf = await fs.readFile(outPath);
    const probed = await probeAudioDurationSec(outPath);
    return {
      buffer: mp4Buf,
      durationSec: probed > 0 ? probed : REEL_TOTAL_DURATION_SEC,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
