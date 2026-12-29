import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import {
  chooseTargetFps,
  computeTargetDimensions,
  evaluateInstagramVideoPlan,
  FFMPEG_BIN,
  inspectMp4Container,
  normalizeVideoForInstagram,
  probeVideoFile,
  type FfprobeOutput,
  type Mp4ContainerInfo,
} from "./social-publisher-video";

const execFileAsync = promisify(execFile);

function makeBox(type: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  header.write(type, 4, 4, "ascii");
  return Buffer.concat([header, payload]);
}

function makeFtyp(majorBrand: string, compatBrands: string[] = []): Buffer {
  const payload = Buffer.alloc(8 + compatBrands.length * 4);
  payload.write(majorBrand.padEnd(4, " "), 0, 4, "ascii");
  payload.writeUInt32BE(0, 4);
  compatBrands.forEach((b, i) => payload.write(b.padEnd(4, " "), 8 + i * 4, 4, "ascii"));
  return makeBox("ftyp", payload);
}

function makeElst(entryCount: number): Buffer {
  const payload = Buffer.alloc(8 + entryCount * 12);
  payload.writeUInt32BE(0, 0); // version + flags
  payload.writeUInt32BE(entryCount, 4);
  return makeBox("elst", payload);
}

function compliantContainer(): Mp4ContainerInfo {
  return {
    isMp4: true,
    majorBrand: "isom",
    compatibleBrands: ["isom", "mp42"],
    hasFaststart: true,
    hasEditList: false,
  };
}

function compliantProbe(): FfprobeOutput {
  return {
    format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2", duration: "12.0", bit_rate: "5000000" },
    streams: [
      {
        index: 0,
        codec_type: "video",
        codec_name: "h264",
        profile: "High",
        level: 40,
        pix_fmt: "yuv420p",
        width: 1080,
        height: 1920,
        sample_aspect_ratio: "1:1",
        field_order: "progressive",
        color_transfer: "bt709",
        r_frame_rate: "30/1",
        avg_frame_rate: "30/1",
        bit_rate: "4800000",
      },
      {
        index: 1,
        codec_type: "audio",
        codec_name: "aac",
        profile: "LC",
        sample_rate: "48000",
        channels: 2,
        bit_rate: "128000",
      },
    ],
  };
}

test("inspectMp4Container detects faststart, moov-at-end, elst edit list, QuickTime ftyp, and truncated buffers", () => {
  const faststartMp4 = Buffer.concat([
    makeFtyp("isom", ["isom", "mp42"]),
    makeBox("moov", makeBox("trak", makeBox("edts", makeElst(0)))),
    makeBox("mdat", Buffer.alloc(16)),
  ]);
  assert.deepEqual(inspectMp4Container(faststartMp4), {
    isMp4: true,
    majorBrand: "isom",
    compatibleBrands: ["isom", "mp42"],
    hasFaststart: true,
    hasEditList: false,
  });

  const nonFaststartWithElst = Buffer.concat([
    makeFtyp("mp42", ["mp42"]),
    makeBox("mdat", Buffer.alloc(16)),
    makeBox("moov", makeBox("trak", makeBox("edts", makeElst(1)))),
  ]);
  const infoEnd = inspectMp4Container(nonFaststartWithElst);
  assert.equal(infoEnd.isMp4, true);
  assert.equal(infoEnd.hasFaststart, false);
  assert.equal(infoEnd.hasEditList, true);

  const qtMov = Buffer.concat([
    makeFtyp("qt  ", ["qt  "]),
    makeBox("moov", Buffer.alloc(8)),
    makeBox("mdat", Buffer.alloc(8)),
  ]);
  const qtInfo = inspectMp4Container(qtMov);
  assert.equal(qtInfo.isMp4, false);
  assert.equal(qtInfo.majorBrand, "qt  ");

  const truncated = Buffer.from([0x00, 0x00, 0x00, 0x02, 0x66, 0x74, 0x79, 0x70]);
  assert.equal(inspectMp4Container(truncated).isMp4, false);
  assert.equal(inspectMp4Container(Buffer.alloc(0)).isMp4, false);
});

test("computeTargetDimensions handles scaling, rotation, odd sizes, SAR, and avoids upscaling", () => {
  assert.deepEqual(computeTargetDimensions(1080, 1920, 0), {
    width: 1080,
    height: 1920,
    displayWidth: 1080,
    displayHeight: 1920,
    needsScale: false,
    needsSarFix: false,
  });

  const fourKPortrait = computeTargetDimensions(2160, 3840, 0);
  assert.equal(fourKPortrait.width, 1080);
  assert.equal(fourKPortrait.height, 1920);
  assert.equal(fourKPortrait.needsScale, true);

  const fourKLandscape = computeTargetDimensions(3840, 2160, 0);
  assert.equal(fourKLandscape.width, 1920);
  assert.equal(fourKLandscape.height, 1080);
  assert.equal(fourKLandscape.needsScale, true);

  const rotated = computeTargetDimensions(1920, 1080, 90);
  assert.equal(rotated.width, 1080);
  assert.equal(rotated.height, 1920);

  const odd = computeTargetDimensions(1081, 1919, 0);
  assert.equal(odd.width, 1080);
  assert.equal(odd.height, 1918);
  assert.equal(odd.needsScale, true);

  const sar = computeTargetDimensions(720, 576, 0, 4, 3);
  assert.equal(sar.needsSarFix, true);
  assert.equal(sar.width, 960);
  assert.equal(sar.height, 576);

  const small = computeTargetDimensions(720, 1280, 0);
  assert.equal(small.width, 720);
  assert.equal(small.height, 1280);
  assert.equal(small.needsScale, false);
});

test("chooseTargetFps snaps near standard rates and clamps bounds", () => {
  assert.equal(chooseTargetFps(null), 30);
  assert.equal(chooseTargetFps(15), 30);
  assert.equal(chooseTargetFps(23.976), 24);
  assert.equal(chooseTargetFps(25.1), 25);
  assert.equal(chooseTargetFps(29.97), 30);
  assert.equal(chooseTargetFps(59.94), 60);
  assert.equal(chooseTargetFps(120), 60);
  assert.equal(chooseTargetFps(37.2), 37);
});

test("evaluateInstagramVideoPlan distinguishes keep, remux, audio-only transcode, and full transcode", () => {
  const keepPlan = evaluateInstagramVideoPlan(compliantProbe(), compliantContainer(), 5_000_000);
  assert.equal(keepPlan.action, "keep");
  assert.equal(keepPlan.videoAction, "copy");
  assert.equal(keepPlan.audioAction, "copy");
  assert.deepEqual(keepPlan.reasons, []);

  // Remux cases
  const noFaststart = evaluateInstagramVideoPlan(
    compliantProbe(),
    { ...compliantContainer(), hasFaststart: false },
    5_000_000,
  );
  assert.equal(noFaststart.action, "remux");
  assert.equal(noFaststart.videoAction, "copy");
  assert.equal(noFaststart.audioAction, "copy");

  const withEditList = evaluateInstagramVideoPlan(
    compliantProbe(),
    { ...compliantContainer(), hasEditList: true },
    5_000_000,
  );
  assert.equal(withEditList.action, "remux");

  const movContainer = evaluateInstagramVideoPlan(
    compliantProbe(),
    { ...compliantContainer(), isMp4: false, majorBrand: "qt  " },
    5_000_000,
  );
  assert.equal(movContainer.action, "remux");

  const probeWithDataTrack = compliantProbe();
  probeWithDataTrack.streams!.push({ index: 2, codec_type: "data", codec_name: "bin_data" });
  const dataTrackPlan = evaluateInstagramVideoPlan(
    probeWithDataTrack,
    compliantContainer(),
    5_000_000,
  );
  assert.equal(dataTrackPlan.action, "remux");

  // Audio missing -> copy video + add silence
  const silentProbe = compliantProbe();
  silentProbe.streams = [silentProbe.streams![0]];
  const silentPlan = evaluateInstagramVideoPlan(silentProbe, compliantContainer(), 5_000_000);
  assert.equal(silentPlan.action, "transcode");
  assert.equal(silentPlan.videoAction, "copy");
  assert.equal(silentPlan.audioAction, "add_silence");

  // Audio MP3 -> copy video + transcode audio
  const mp3Probe = compliantProbe();
  mp3Probe.streams![1] = {
    index: 1,
    codec_type: "audio",
    codec_name: "mp3",
    sample_rate: "44100",
    channels: 2,
    bit_rate: "192000",
  };
  const mp3Plan = evaluateInstagramVideoPlan(mp3Probe, compliantContainer(), 5_000_000);
  assert.equal(mp3Plan.action, "transcode");
  assert.equal(mp3Plan.videoAction, "copy");
  assert.equal(mp3Plan.audioAction, "transcode");

  // Video incompatibilities
  const hevcProbe = compliantProbe();
  hevcProbe.streams![0].codec_name = "hevc";
  assert.equal(evaluateInstagramVideoPlan(hevcProbe, compliantContainer(), 5_000_000).videoAction, "transcode");

  const tenBitProbe = compliantProbe();
  tenBitProbe.streams![0].pix_fmt = "yuv420p10le";
  assert.equal(evaluateInstagramVideoPlan(tenBitProbe, compliantContainer(), 5_000_000).videoAction, "transcode");

  const hdrProbe = compliantProbe();
  hdrProbe.streams![0].color_transfer = "smpte2084";
  assert.equal(evaluateInstagramVideoPlan(hdrProbe, compliantContainer(), 5_000_000).videoAction, "transcode");

  const vfrProbe = compliantProbe();
  vfrProbe.streams![0].r_frame_rate = "60/1";
  vfrProbe.streams![0].avg_frame_rate = "29.97";
  assert.equal(evaluateInstagramVideoPlan(vfrProbe, compliantContainer(), 5_000_000).videoAction, "transcode");

  const interlacedProbe = compliantProbe();
  interlacedProbe.streams![0].field_order = "tt";
  const interlacedPlan = evaluateInstagramVideoPlan(interlacedProbe, compliantContainer(), 5_000_000);
  assert.equal(interlacedPlan.videoAction, "transcode");
  assert.equal(interlacedPlan.deinterlace, true);

  const rotatedProbe = compliantProbe();
  rotatedProbe.streams![0].side_data_list = [{ rotation: -90 }];
  const rotatedPlan = evaluateInstagramVideoPlan(rotatedProbe, compliantContainer(), 5_000_000);
  assert.equal(rotatedPlan.videoAction, "transcode");
  assert.equal(rotatedPlan.rotationDeg, 270);
  assert.equal(rotatedPlan.targetWidth, 1920);
  assert.equal(rotatedPlan.targetHeight, 1080);

  const bigProbe = compliantProbe();
  bigProbe.streams![0].width = 2160;
  bigProbe.streams![0].height = 3840;
  const bigPlan = evaluateInstagramVideoPlan(bigProbe, compliantContainer(), 5_000_000);
  assert.equal(bigPlan.videoAction, "transcode");
  assert.equal(bigPlan.targetWidth, 1080);
  assert.equal(bigPlan.targetHeight, 1920);

  const highBitrateProbe = compliantProbe();
  highBitrateProbe.streams![0].bit_rate = "30000000";
  assert.equal(evaluateInstagramVideoPlan(highBitrateProbe, compliantContainer(), 5_000_000).videoAction, "transcode");

  // Audio-only file throws
  assert.throws(
    () =>
      evaluateInstagramVideoPlan(
        { streams: [{ index: 0, codec_type: "audio", codec_name: "aac" }] },
        compliantContainer(),
        1024,
      ),
    /keine gültige Videospur/,
  );
});

async function runFfmpeg(args: string[]): Promise<void> {
  await execFileAsync(FFMPEG_BIN, ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    timeout: 60_000,
    windowsHide: true,
  });
}

test("FFmpeg integration: keep, remux, and transcode are accurate and idempotent", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "social-ig-test-"));
  try {
    // 1. Already compliant MP4 -> action: "keep", identical buffer
    const compliantPath = path.join(tmpDir, "compliant.mp4");
    await runFfmpeg([
      "-f", "lavfi", "-i", "testsrc2=size=360x640:rate=30:duration=1",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1",
      "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.1", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "128k", "-ar", "48000", "-ac", "2",
      "-shortest", "-movflags", "+faststart", "-use_editlist", "0",
      compliantPath,
    ]);
    const compliantBuf = await fs.readFile(compliantPath);
    const keepResult = await normalizeVideoForInstagram(compliantBuf, "compliant.mp4");
    assert.equal(keepResult.action, "keep");
    assert.ok(keepResult.buffer.equals(compliantBuf));

    // 2. Compliant streams without +faststart -> action: "remux", second pass -> "keep"
    const noFaststartPath = path.join(tmpDir, "no-faststart.mp4");
    await runFfmpeg([
      "-i", compliantPath,
      "-c", "copy",
      "-use_editlist", "0",
      noFaststartPath,
    ]);
    const noFaststartBuf = await fs.readFile(noFaststartPath);
    const remuxResult = await normalizeVideoForInstagram(noFaststartBuf, "no-faststart.mp4");
    assert.equal(remuxResult.action, "remux");
    const remuxSecondPass = await normalizeVideoForInstagram(remuxResult.buffer, "remuxed.mp4");
    assert.equal(remuxSecondPass.action, "keep");

    // 3. Non-compliant silent yuv444p 15fps MOV -> action: "transcode", second pass -> "keep"
    const badPath = path.join(tmpDir, "bad.mov");
    await runFfmpeg([
      "-f", "lavfi", "-i", "testsrc2=size=361x641:rate=15:duration=1",
      "-c:v", "libx264", "-pix_fmt", "yuv444p",
      "-an",
      "-f", "mov",
      badPath,
    ]);
    const badBuf = await fs.readFile(badPath);
    const transcodeResult = await normalizeVideoForInstagram(badBuf, "bad.mov");
    assert.equal(transcodeResult.action, "transcode");
    assert.equal(transcodeResult.mimeType, "video/mp4");

    const containerInfo = inspectMp4Container(transcodeResult.buffer);
    assert.equal(containerInfo.isMp4, true);
    assert.equal(containerInfo.hasFaststart, true);
    assert.equal(containerInfo.hasEditList, false);

    const outPath = path.join(tmpDir, "transcoded.mp4");
    await fs.writeFile(outPath, transcodeResult.buffer);
    const outProbe = await probeVideoFile(outPath);
    const videoStream = outProbe.streams?.find((s) => s.codec_type === "video");
    const audioStream = outProbe.streams?.find((s) => s.codec_type === "audio");
    assert.equal(videoStream?.codec_name, "h264");
    assert.equal(videoStream?.pix_fmt, "yuv420p");
    assert.equal((videoStream?.width ?? 1) % 2, 0);
    assert.equal((videoStream?.height ?? 1) % 2, 0);
    assert.equal(audioStream?.codec_name, "aac");
    assert.equal(Number(audioStream?.sample_rate), 48000);
    assert.equal(audioStream?.channels, 2);

    const idempotent = await normalizeVideoForInstagram(transcodeResult.buffer, "transcoded.mp4");
    assert.equal(idempotent.action, "keep");
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
});
