import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
export const FFPROBE_BIN = process.env.FFPROBE_PATH || "ffprobe";

export const INSTAGRAM_MAX_DIMENSION = 1920;
export const INSTAGRAM_MIN_FPS = 23;
export const INSTAGRAM_MAX_FPS = 60;
export const INSTAGRAM_MAX_VIDEO_BITRATE = 25_000_000;
export const INSTAGRAM_MAX_AUDIO_BITRATE = 256_000;
export const INSTAGRAM_ALLOWED_SAMPLE_RATES = new Set([44100, 48000]);
export const INSTAGRAM_MAX_FILE_BYTES = 300 * 1024 * 1024;
export const INSTAGRAM_ALLOWED_H264_PROFILES = new Set([
  "constrained baseline",
  "baseline",
  "main",
  "high",
]);
export const HDR_COLOR_TRANSFERS = new Set(["smpte2084", "arib-std-b67", "smpte428"]);
export const MP4_MAJOR_BRANDS = new Set([
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "mp41",
  "mp42",
  "avc1",
  "m4v ",
]);

const STANDARD_FPS_TARGETS = [24, 25, 30, 50, 60] as const;
const MP4_CONTAINER_BOXES = new Set(["moov", "trak", "edts"]);
const DEFAULT_FFMPEG_IDLE_TIMEOUT_MS = 3 * 60_000;
const HARD_FFMPEG_TIMEOUT_MS = 12 * 60_000;
const DEFAULT_MAX_VIDEO_BITRATE_MBPS = 16;

export interface Mp4ContainerInfo {
  isMp4: boolean;
  majorBrand: string | null;
  compatibleBrands: string[];
  hasFaststart: boolean;
  hasEditList: boolean;
}

export interface FfprobeStream {
  index?: number;
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  level?: number;
  pix_fmt?: string;
  width?: number;
  height?: number;
  sample_aspect_ratio?: string;
  field_order?: string;
  color_transfer?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  bit_rate?: string;
  sample_rate?: string;
  channels?: number;
  duration?: string;
  disposition?: {
    attached_pic?: number;
    [key: string]: number | undefined;
  };
  tags?: {
    rotate?: string;
    [key: string]: string | undefined;
  };
  side_data_list?: Array<{
    side_data_type?: string;
    rotation?: number | string;
    [key: string]: unknown;
  }>;
}

export interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: {
    format_name?: string;
    duration?: string;
    bit_rate?: string;
    size?: string;
  };
}

export type VideoNormalizationAction = "keep" | "remux" | "transcode";

export interface InstagramVideoPlan {
  action: VideoNormalizationAction;
  videoAction: "copy" | "transcode";
  audioAction: "copy" | "transcode" | "add_silence";
  reasons: string[];
  deinterlace: boolean;
  needsScale: boolean;
  needsSarFix: boolean;
  rotationDeg: number;
  targetWidth: number;
  targetHeight: number;
  targetFps: number;
  maxVideoBitrateMbps: number;
  width: number;
  height: number;
  durationSec: number | undefined;
}

export interface VideoNormalizationSummary {
  action: VideoNormalizationAction;
  reasons: string[];
}

export interface NormalizedVideoResult {
  buffer: Buffer;
  mimeType: "video/mp4";
  width?: number;
  height?: number;
  durationSec?: number;
  action: VideoNormalizationAction;
  reasons: string[];
}

interface ParsedBox {
  type: string;
  start: number;
  end: number;
  headerSize: number;
}

function readTopLevelBoxes(buffer: Buffer, start: number, end: number): ParsedBox[] {
  const boxes: ParsedBox[] = [];
  let offset = start;
  const limit = Math.min(end, buffer.length);

  while (offset + 8 <= limit) {
    const size32 = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    let headerSize = 8;
    let boxSize = size32;

    if (size32 === 1) {
      if (offset + 16 > limit) break;
      const bigSize = buffer.readBigUInt64BE(offset + 8);
      if (bigSize > BigInt(limit - offset)) break;
      boxSize = Number(bigSize);
      headerSize = 16;
    } else if (size32 === 0) {
      boxSize = limit - offset;
    }

    if (boxSize < headerSize || offset + boxSize > limit) {
      break;
    }

    boxes.push({
      type,
      start: offset,
      end: offset + boxSize,
      headerSize,
    });
    offset += boxSize;
  }

  return boxes;
}

function findEditList(buffer: Buffer, start: number, end: number): boolean {
  const boxes = readTopLevelBoxes(buffer, start, end);
  for (const box of boxes) {
    if (box.type === "elst") {
      // FullBox: 4 bytes version+flags + 4 bytes entry_count
      if (box.end - box.start >= box.headerSize + 8) {
        const entryCount = buffer.readUInt32BE(box.start + box.headerSize + 4);
        if (entryCount > 0) return true;
      }
      continue;
    }
    if (MP4_CONTAINER_BOXES.has(box.type)) {
      if (findEditList(buffer, box.start + box.headerSize, box.end)) {
        return true;
      }
    }
  }
  return false;
}

export function inspectMp4Container(buffer: Buffer): Mp4ContainerInfo {
  const info: Mp4ContainerInfo = {
    isMp4: false,
    majorBrand: null,
    compatibleBrands: [],
    hasFaststart: false,
    hasEditList: false,
  };

  if (!buffer || buffer.length < 8) {
    return info;
  }

  const boxes = readTopLevelBoxes(buffer, 0, buffer.length);
  let moovOffset = -1;
  let mdatOffset = -1;

  for (const box of boxes) {
    if (box.type === "ftyp" && info.majorBrand === null) {
      const payloadStart = box.start + box.headerSize;
      if (box.end - payloadStart >= 8) {
        const major = buffer.toString("ascii", payloadStart, payloadStart + 4).toLowerCase();
        info.majorBrand = major;
        const compatBrands: string[] = [];
        for (let pos = payloadStart + 8; pos + 4 <= box.end; pos += 4) {
          compatBrands.push(buffer.toString("ascii", pos, pos + 4).toLowerCase());
        }
        info.compatibleBrands = compatBrands;
        if (major !== "qt  ") {
          info.isMp4 =
            MP4_MAJOR_BRANDS.has(major) ||
            compatBrands.some((b) => b === "isom" || b === "mp41" || b === "mp42");
        }
      }
    } else if (box.type === "moov" && moovOffset === -1) {
      moovOffset = box.start;
      if (findEditList(buffer, box.start + box.headerSize, box.end)) {
        info.hasEditList = true;
      }
    } else if (box.type === "mdat" && mdatOffset === -1) {
      mdatOffset = box.start;
    }
  }

  info.hasFaststart = moovOffset !== -1 && (mdatOffset === -1 || moovOffset < mdatOffset);
  return info;
}

export function parseFraction(raw?: string): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === "N/A") return null;
  if (trimmed.includes("/")) {
    const [numStr, denStr] = trimmed.split("/");
    const num = Number(numStr);
    const den = Number(denStr);
    if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
      return null;
    }
    return num / den;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseSar(raw?: string): { num: number; den: number } | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === "N/A") return null;
  const sep = trimmed.includes(":") ? ":" : trimmed.includes("/") ? "/" : null;
  if (!sep) return null;
  const [numStr, denStr] = trimmed.split(sep);
  const num = Number(numStr);
  const den = Number(denStr);
  if (!Number.isFinite(num) || !Number.isFinite(den) || num <= 0 || den <= 0) {
    return null;
  }
  return { num, den };
}

export function extractRotationDegrees(stream: FfprobeStream): number {
  let raw: number | null = null;
  if (stream.tags?.rotate !== undefined) {
    const parsed = Number(stream.tags.rotate);
    if (Number.isFinite(parsed)) raw = parsed;
  }
  if (raw === null && Array.isArray(stream.side_data_list)) {
    for (const sd of stream.side_data_list) {
      if (sd && sd.rotation !== undefined) {
        const parsed = Number(sd.rotation);
        if (Number.isFinite(parsed)) {
          raw = parsed;
          break;
        }
      }
    }
  }
  if (raw === null) return 0;
  const normalized = ((raw % 360) + 360) % 360;
  return normalized === 360 ? 0 : normalized;
}

function toEvenPixel(value: number): number {
  return Math.max(2, Math.floor(value / 2) * 2);
}

export function computeTargetDimensions(
  codedWidth: number,
  codedHeight: number,
  rotationDeg: number,
  sarNum?: number,
  sarDen?: number,
): {
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  needsScale: boolean;
  needsSarFix: boolean;
} {
  const normalizedRot = ((Math.round(rotationDeg) % 360) + 360) % 360;
  const swap = normalizedRot % 180 === 90;
  const rotatedW = swap ? codedHeight : codedWidth;
  const rotatedH = swap ? codedWidth : codedHeight;

  const hasValidSar =
    typeof sarNum === "number" &&
    typeof sarDen === "number" &&
    Number.isFinite(sarNum) &&
    Number.isFinite(sarDen) &&
    sarNum > 0 &&
    sarDen > 0;
  const sarRatio = hasValidSar ? sarNum / sarDen : 1;
  const needsSarFix = hasValidSar && Math.abs(sarRatio - 1) > 0.01;

  const displayWidth = needsSarFix ? rotatedW * sarRatio : rotatedW;
  const displayHeight = rotatedH;

  let scaledW = displayWidth;
  let scaledH = displayHeight;
  const maxSide = Math.max(scaledW, scaledH);
  if (maxSide > INSTAGRAM_MAX_DIMENSION) {
    const scale = INSTAGRAM_MAX_DIMENSION / maxSide;
    scaledW *= scale;
    scaledH *= scale;
  }

  const width = toEvenPixel(Math.round(scaledW));
  const height = toEvenPixel(Math.round(scaledH));
  const needsScale = width !== Math.round(displayWidth) || height !== Math.round(displayHeight);

  return {
    width,
    height,
    displayWidth,
    displayHeight,
    needsScale,
    needsSarFix,
  };
}

export function chooseTargetFps(avgFps: number | null): number {
  if (avgFps === null || !Number.isFinite(avgFps) || avgFps < INSTAGRAM_MIN_FPS) {
    return 30;
  }
  if (avgFps > INSTAGRAM_MAX_FPS) {
    return 60;
  }
  for (const candidate of STANDARD_FPS_TARGETS) {
    if (Math.abs(avgFps - candidate) <= 0.5) {
      return candidate;
    }
  }
  return Math.min(60, Math.max(24, Math.round(avgFps)));
}

function parsePositiveNumber(raw?: string | number): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function evaluateInstagramVideoPlan(
  probe: FfprobeOutput,
  container: Mp4ContainerInfo,
  fileSizeBytes: number,
): InstagramVideoPlan {
  const streams = Array.isArray(probe.streams) ? probe.streams : [];
  const videoStreams = streams.filter(
    (s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1,
  );
  const video = videoStreams[0];
  if (!video) {
    throw new Error("Die Datei enthält keine gültige Videospur.");
  }

  const audioStreams = streams.filter((s) => s.codec_type === "audio");
  const audio = audioStreams[0];

  const codedWidth = parsePositiveNumber(video.width) ?? 0;
  const codedHeight = parsePositiveNumber(video.height) ?? 0;
  if (codedWidth === 0 || codedHeight === 0) {
    throw new Error("Die Videomaße konnten nicht ermittelt werden.");
  }

  const durationSec =
    parsePositiveNumber(probe.format?.duration) ??
    parsePositiveNumber(video.duration) ??
    parsePositiveNumber(audio?.duration);

  const reasons: string[] = [];
  let containerNeedsFix = false;
  let videoNeedsReencode = false;
  let deinterlace = false;

  // Container & Zusatzspuren
  if (!container.isMp4) {
    containerNeedsFix = true;
    reasons.push("Container ist nicht MP4");
  }
  if (!container.hasFaststart) {
    containerNeedsFix = true;
    reasons.push("moov-Atom liegt nicht am Dateianfang (faststart fehlt)");
  }
  if (container.hasEditList) {
    containerNeedsFix = true;
    reasons.push("Container enthält Edit-Lists");
  }
  const hasUnwantedStreams =
    streams.some(
      (s) =>
        (s.codec_type !== "video" && s.codec_type !== "audio") ||
        s.disposition?.attached_pic === 1,
    ) ||
    videoStreams.length > 1 ||
    audioStreams.length > 1;
  if (hasUnwantedStreams) {
    containerNeedsFix = true;
    reasons.push("Container enthält zusätzliche Daten-/Timecode- oder Nebenspuren");
  }

  // Video-Prüfung
  const codecName = (video.codec_name ?? "").toLowerCase();
  if (codecName !== "h264") {
    videoNeedsReencode = true;
    reasons.push(`Video-Codec ist ${video.codec_name || "unbekannt"} statt H.264`);
  }

  const profile = (video.profile ?? "").toLowerCase();
  if (!INSTAGRAM_ALLOWED_H264_PROFILES.has(profile)) {
    videoNeedsReencode = true;
    reasons.push(`H.264-Profil nicht kompatibel (${video.profile || "unbekannt"})`);
  }

  if (typeof video.level === "number" && (video.level <= 0 || video.level > 42)) {
    videoNeedsReencode = true;
    reasons.push(`H.264-Level zu hoch oder ungültig (${video.level})`);
  }

  if (video.pix_fmt !== "yuv420p") {
    videoNeedsReencode = true;
    reasons.push(`Pixel-Format ist ${video.pix_fmt || "unbekannt"} statt yuv420p`);
  }

  const colorTransfer = (video.color_transfer ?? "").toLowerCase();
  if (colorTransfer && HDR_COLOR_TRANSFERS.has(colorTransfer)) {
    videoNeedsReencode = true;
    reasons.push(`HDR-Farbraum (${video.color_transfer}) statt SDR`);
  }

  const fieldOrder = (video.field_order ?? "").toLowerCase();
  if (fieldOrder && fieldOrder !== "progressive" && fieldOrder !== "unknown") {
    videoNeedsReencode = true;
    deinterlace = true;
    reasons.push(`Interlaced-Video (${video.field_order})`);
  }

  const rotationDeg = extractRotationDegrees(video);
  if (rotationDeg !== 0) {
    videoNeedsReencode = true;
    reasons.push(`Video enthält Rotations-Metadaten (${rotationDeg}°)`);
  }

  const sar = parseSar(video.sample_aspect_ratio);
  const dims = computeTargetDimensions(codedWidth, codedHeight, rotationDeg, sar?.num, sar?.den);
  if (dims.needsSarFix) {
    videoNeedsReencode = true;
    reasons.push(`Pixel-Seitenverhältnis ist nicht quadratisch (${video.sample_aspect_ratio})`);
  }
  if (
    dims.needsScale ||
    codedWidth % 2 !== 0 ||
    codedHeight % 2 !== 0 ||
    codedWidth > INSTAGRAM_MAX_DIMENSION ||
    codedHeight > INSTAGRAM_MAX_DIMENSION
  ) {
    videoNeedsReencode = true;
    reasons.push(
      `Auflösung ${codedWidth}×${codedHeight} wird auf ${dims.width}×${dims.height} angepasst`,
    );
  }

  const avgFps = parseFraction(video.avg_frame_rate);
  const rFps = parseFraction(video.r_frame_rate);
  if (avgFps === null || avgFps < INSTAGRAM_MIN_FPS || avgFps > INSTAGRAM_MAX_FPS + 0.05) {
    videoNeedsReencode = true;
    reasons.push(
      `Bildrate außerhalb 23–60 fps (${avgFps !== null ? avgFps.toFixed(2) : "unbekannt"})`,
    );
  } else if (rFps !== null && Math.abs(rFps - avgFps) > 1.0) {
    videoNeedsReencode = true;
    reasons.push(`Variable Bildrate erkannt (avg ${avgFps.toFixed(2)} / r ${rFps.toFixed(2)})`);
  }

  const videoBitrate =
    parsePositiveNumber(video.bit_rate) ?? parsePositiveNumber(probe.format?.bit_rate);
  if (videoBitrate !== undefined && videoBitrate > INSTAGRAM_MAX_VIDEO_BITRATE) {
    videoNeedsReencode = true;
    reasons.push(`Video-Bitrate überschreitet 25 Mbit/s`);
  }

  if (fileSizeBytes > INSTAGRAM_MAX_FILE_BYTES) {
    videoNeedsReencode = true;
    reasons.push("Dateigröße überschreitet 300 MB");
  }

  // Audio-Prüfung
  let audioAction: "copy" | "transcode" | "add_silence" = "copy";
  if (!audio) {
    audioAction = "add_silence";
    reasons.push("Tonloses Video – stille AAC-Spur wird ergänzt");
  } else {
    const audioCodec = (audio.codec_name ?? "").toLowerCase();
    const audioProfile = (audio.profile ?? "").toLowerCase();
    const sampleRate = parsePositiveNumber(audio.sample_rate);
    const channels = parsePositiveNumber(audio.channels);
    const audioBitrate = parsePositiveNumber(audio.bit_rate);

    const audioReasons: string[] = [];
    if (audioCodec !== "aac") {
      audioReasons.push(`Audio-Codec ist ${audio.codec_name || "unbekannt"} statt AAC`);
    }
    if (audioProfile && audioProfile !== "lc") {
      audioReasons.push(`AAC-Profil ist ${audio.profile} statt LC`);
    }
    if (sampleRate === undefined || !INSTAGRAM_ALLOWED_SAMPLE_RATES.has(Math.round(sampleRate))) {
      audioReasons.push(`Abtastrate ist ${audio.sample_rate || "unbekannt"} Hz statt 44.1/48 kHz`);
    }
    if (channels !== 1 && channels !== 2) {
      audioReasons.push(`Audiokanäle: ${audio.channels ?? "unbekannt"} statt Mono/Stereo`);
    }
    if (audioBitrate !== undefined && audioBitrate > INSTAGRAM_MAX_AUDIO_BITRATE) {
      audioReasons.push("Audio-Bitrate überschreitet 256 kbit/s");
    }

    if (audioReasons.length > 0) {
      audioAction = "transcode";
      reasons.push(...audioReasons);
    }
  }

  const targetFps = chooseTargetFps(avgFps ?? rFps);
  const maxVideoBitrateMbps =
    durationSec && durationSec > 0
      ? Math.max(2, Math.min(DEFAULT_MAX_VIDEO_BITRATE_MBPS, Math.floor((270 * 8) / durationSec)))
      : DEFAULT_MAX_VIDEO_BITRATE_MBPS;

  let action: VideoNormalizationAction;
  if (!videoNeedsReencode && audioAction === "copy" && !containerNeedsFix) {
    action = "keep";
  } else if (!videoNeedsReencode && audioAction === "copy" && containerNeedsFix) {
    action = "remux";
  } else {
    action = "transcode";
  }

  return {
    action,
    videoAction: videoNeedsReencode ? "transcode" : "copy",
    audioAction,
    reasons,
    deinterlace,
    needsScale: dims.needsScale,
    needsSarFix: dims.needsSarFix,
    rotationDeg,
    targetWidth: dims.width,
    targetHeight: dims.height,
    targetFps,
    maxVideoBitrateMbps,
    width: dims.width,
    height: dims.height,
    durationSec: durationSec ? Math.round(durationSec * 10) / 10 : undefined,
  };
}

export function buildInstagramFfmpegArgs(
  inputPath: string,
  outputPath: string,
  plan: InstagramVideoPlan,
): string[] {
  const args: string[] = [
    "-y",
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostats",
    "-progress",
    "pipe:1",
    "-i",
    inputPath,
  ];

  if (plan.audioAction === "add_silence") {
    args.push("-f", "lavfi");
    if (plan.durationSec && plan.durationSec > 0) {
      args.push("-t", (plan.durationSec + 0.5).toFixed(3));
    }
    args.push("-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
  }

  args.push(
    "-map",
    "0:V:0",
    "-map",
    plan.audioAction === "add_silence" ? "1:a:0" : "0:a:0",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
  );

  if (plan.videoAction === "copy") {
    args.push("-c:v", "copy");
  } else {
    const filters: string[] = [];
    if (plan.deinterlace) {
      filters.push("yadif=mode=0:parity=-1:deint=1");
    }
    if (plan.needsScale || plan.needsSarFix || plan.rotationDeg !== 0) {
      filters.push(`scale=${plan.targetWidth}:${plan.targetHeight},setsar=1`);
    }
    filters.push("format=yuv420p");

    const level = plan.targetFps > 30 ? "4.2" : "4.1";
    args.push(
      "-vf",
      filters.join(","),
      "-c:v",
      "libx264",
      "-threads:v",
      "4",
      "-preset",
      "fast",
      "-profile:v",
      "high",
      "-level:v",
      level,
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "21",
      "-maxrate",
      `${plan.maxVideoBitrateMbps}M`,
      "-bufsize",
      `${plan.maxVideoBitrateMbps * 2}M`,
      "-fps_mode",
      "cfr",
      "-r",
      String(plan.targetFps),
      "-g",
      String(plan.targetFps * 2),
      "-keyint_min",
      String(plan.targetFps),
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-color_range",
      "tv",
    );
  }

  if (plan.audioAction === "copy") {
    args.push("-c:a", "copy");
  } else {
    args.push(
      "-c:a",
      "aac",
      "-profile:a",
      "aac_low",
      "-b:a",
      "128k",
      "-ar",
      "48000",
      "-ac",
      "2",
    );
  }

  if (plan.audioAction === "add_silence") {
    args.push("-shortest");
  }

  args.push("-movflags", "+faststart+negative_cts_offsets", "-use_editlist", "0", "-f", "mp4", outputPath);
  return args;
}

export async function probeVideoFile(filePath: string): Promise<FfprobeOutput> {
  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      {
        timeout: 30_000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      },
    );
    const parsed = JSON.parse(stdout) as FfprobeOutput;
    if (!parsed || typeof parsed !== "object") {
      throw new Error("ffprobe hat keine gültigen Videometadaten zurückgegeben.");
    }
    return parsed;
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr?.code === "ENOENT") {
      throw new Error(
        "FFprobe ist auf dem Server nicht verfügbar. Bitte FFmpeg/FFprobe installieren.",
        { cause: err },
      );
    }
    if (err instanceof SyntaxError) {
      throw new Error("Videometadaten konnten nicht gelesen werden.", { cause: err });
    }
    throw new Error(
      "Die Videodatei konnte nicht analysiert werden. Bitte prüfe, ob die Datei unbeschädigt ist.",
      { cause: err },
    );
  }
}

export async function runFfmpegProcess(
  args: string[],
  idleTimeoutMs = DEFAULT_FFMPEG_IDLE_TIMEOUT_MS,
): Promise<void> {
  const startedAt = Date.now();
  const child = spawn(FFMPEG_BIN, args, {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const progress = createInterface({ input: child.stdout });
  let lastFrame = -1;
  let lastOutTimeUs = -1;
  let timedOut = false;
  let stderr = "";

  const maxTotalMs = Math.max(idleTimeoutMs, HARD_FFMPEG_TIMEOUT_MS);
  const idleTimer = setTimeout(() => {
    timedOut = child.kill("SIGKILL");
  }, idleTimeoutMs);
  const totalTimer = setTimeout(() => {
    timedOut = child.kill("SIGKILL");
  }, maxTotalMs);

  progress.on("line", (line) => {
    if (line.startsWith("frame=")) {
      const frame = Number(line.slice("frame=".length));
      if (Number.isSafeInteger(frame) && frame > lastFrame) {
        lastFrame = frame;
        idleTimer.refresh();
      }
      return;
    }
    if (line.startsWith("out_time_us=")) {
      const outTimeUs = Number(line.slice("out_time_us=".length));
      if (Number.isSafeInteger(outTimeUs) && outTimeUs > lastOutTimeUs) {
        lastOutTimeUs = outTimeUs;
        idleTimer.refresh();
      }
    }
  });

  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-4096);
  });

  try {
    const [code, signal] = (await once(child, "close").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        throw new Error(
          "FFmpeg ist auf dem Server nicht verfügbar. Bitte FFmpeg installieren.",
          { cause: error },
        );
      }
      throw new Error(
        `Video-Umwandlung fehlgeschlagen: FFmpeg konnte nicht gestartet werden (${error.code ?? "unbekannter Fehler"}).`,
        { cause: error },
      );
    })) as [number | null, NodeJS.Signals | null];

    if (code === 0 && !timedOut) return;

    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    const detail = timedOut
      ? `FFmpeg-Zeitüberschreitung nach ${elapsedSec} Sekunden.`
      : `FFmpeg-Status ${signal ?? code ?? "unbekannt"} nach ${elapsedSec} Sekunden.`;
    throw new Error(
      `Video-Umwandlung fehlgeschlagen: ${detail}${stderr.trim() ? `\n${stderr.trim()}` : ""}`,
    );
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(totalTimer);
    progress.close();
  }
}

function sanitizeInputExtension(originalName: string): string {
  const rawExt = path.extname(originalName || "").replace(/^\./, "").toLowerCase();
  const safeExt = rawExt.replace(/[^a-z0-9]/g, "");
  return safeExt || "mp4";
}

export async function normalizeVideoForInstagram(
  buffer: Buffer,
  originalName: string,
): Promise<NormalizedVideoResult> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "social-ig-video-"));
  const ext = sanitizeInputExtension(originalName);
  const inputPath = path.join(tmpDir, `input.${ext}`);
  const outputPath = path.join(tmpDir, "output.mp4");

  try {
    await fs.writeFile(inputPath, buffer);
    const container = inspectMp4Container(buffer);
    const probe = await probeVideoFile(inputPath);
    const plan = evaluateInstagramVideoPlan(probe, container, buffer.byteLength);

    if (plan.action === "keep") {
      return {
        buffer,
        mimeType: "video/mp4",
        width: plan.width,
        height: plan.height,
        durationSec: plan.durationSec,
        action: "keep",
        reasons: [],
      };
    }

    const args = buildInstagramFfmpegArgs(inputPath, outputPath, plan);
    await runFfmpegProcess(args);

    const outBuffer = await fs.readFile(outputPath);
    if (outBuffer.byteLength === 0) {
      throw new Error("Die umgewandelte Videodatei ist leer.");
    }
    if (outBuffer.byteLength > INSTAGRAM_MAX_FILE_BYTES) {
      throw new Error(
        "Das umgewandelte Video überschreitet weiterhin das Instagram-Limit von 300 MB.",
      );
    }

    const outProbe = await probeVideoFile(outputPath);
    const outVideo = outProbe.streams?.find(
      (s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1,
    );
    const outRot = outVideo ? extractRotationDegrees(outVideo) : 0;
    const outW = parsePositiveNumber(outVideo?.width);
    const outH = parsePositiveNumber(outVideo?.height);
    const outDims =
      outW && outH ? computeTargetDimensions(outW, outH, outRot) : null;
    const outDuration =
      parsePositiveNumber(outProbe.format?.duration) ??
      parsePositiveNumber(outVideo?.duration) ??
      plan.durationSec;

    return {
      buffer: outBuffer,
      mimeType: "video/mp4",
      width: outDims?.width ?? plan.width,
      height: outDims?.height ?? plan.height,
      durationSec: outDuration ? Math.round(outDuration * 10) / 10 : undefined,
      action: plan.action,
      reasons: plan.reasons,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
