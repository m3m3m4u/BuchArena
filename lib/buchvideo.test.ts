import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import {
  buildBuchvideoCaptionPrompt,
  generateBuchvideoCaption,
} from "./buchvideo-caption-ai";
import {
  renderBuchvideoVariant,
  renderSlidePngBuffer,
} from "./buchvideo-render";
import {
  BUCHVIDEO_STORAGE_PREFIX,
  deleteBuchvideoAsset,
  isSafeBuchvideoKey,
  putBuchvideoAsset,
} from "./buchvideo-storage";
import {
  buildCustomVariantSpec,
  STANDARD_VIDEO_VARIANTS,
  type BuchvideoSlideData,
} from "./buchvideo-types";

const execFileAsync = promisify(execFile);

const SAMPLE_SLIDES: BuchvideoSlideData = {
  buchtitel: "Hüter in Ausbildung",
  untertitel: "Eine Episode endet. Eine neue beginnt.",
  autorName: "Martina Zöchinger",
  erscheinungsjahr: "2026",
  genre: "Fantasy",
  verlag: "BuchArena Edition",
  coverInfo: "Stimmungsvolles Aquarell-Design",
  besonderheit:
    "Verbindet leise Gefühle mit magischen Elementen und tiefen Lebensfragen.",
  hauptfigur: "Eine suchende Seele zwischen Erinnerung und Neubeginn",
  thema: "Abschied, Hoffnung und das Weitergehen nach einer großen Wende",
  inhalt:
    "Nach einem unerwarteten Übergang entdeckt die Hauptfigur eine völlig neue Aufgabe.",
  schwerpunkt: "Emotionale Tiefe und philosophische Erkenntnisse",
  autorHeading: "Die Autorin",
  autorDisplayName: "Martina Zöchinger",
  autorHerkunft: "Österreich",
  autorBeruf: "Autorin",
  autorStil: "Bildhaft, einfühlsam und fesselnd",
  autorMotivation: "Menschen Mut für neue Lebensabschnitte zu machen",
  zusammenfassung: [
    "Packender Einstieg ohne Spoiler",
    "Berührende Figuren mit Entwicklung",
    "Realität trifft auf leise Magie",
    "Ideal für Fans tiefgründiger Fantasy",
  ],
};

const SAMPLE_TEXTS: [string, string, string, string, string] = [
  "In diesem Video stelle ich dir das Buch Hüter in Ausbildung vor.",
  "Erschienen 2026 im Genre Fantasy, mit einer ganz besonderen Atmosphäre.",
  "Im Mittelpunkt steht eine Hauptfigur auf der Suche nach einem Neubeginn.",
  "Geschrieben wurde das Buch von Martina Zöchinger aus Österreich.",
  "Mein Fazit: Eine gefühlvolle Geschichte, jetzt entdecken auf Bucharena.org.",
];

test("STANDARD_VIDEO_VARIANTS contains 1x 16:9 and 4x 9:16 variants", () => {
  assert.equal(STANDARD_VIDEO_VARIANTS.length, 5);
  const wide = STANDARD_VIDEO_VARIANTS.filter((v) => v.aspect === "16:9");
  const vertical = STANDARD_VIDEO_VARIANTS.filter((v) => v.aspect === "9:16");
  assert.equal(wide.length, 1);
  assert.equal(vertical.length, 4);
  assert.deepEqual(wide[0].slides, [1, 2, 3, 4, 5]);
  assert.deepEqual(
    vertical.map((v) => v.slides),
    [
      [1, 2, 3, 4, 5],
      [1, 3, 5],
      [1, 2, 5],
      [1, 4, 5],
    ],
  );
});

test("buildCustomVariantSpec validates and normalizes slide numbers", () => {
  const custom = buildCustomVariantSpec("9:16", [5, 1, 3, 5], "Kurz-Teaser");
  assert.equal(custom.aspect, "9:16");
  assert.deepEqual(custom.slides, [1, 3, 5]);
  assert.equal(custom.key, "custom_9x16_135");
  assert.equal(custom.label, "Kurz-Teaser");
});

test("isSafeBuchvideoKey enforces buchvideo-v6/ prefix and rejects traversal", () => {
  assert.equal(isSafeBuchvideoKey("buchvideo-v6/abc/videos/v.mp4"), true);
  assert.equal(isSafeBuchvideoKey("bucharena-sprecher/x.mp3"), false);
  assert.equal(isSafeBuchvideoKey("buchvideo-v6/../secret.txt"), false);
  assert.equal(isSafeBuchvideoKey("buchvideo-v6/\\bad"), false);
});

test("Caption prompt and generator produce complete German draft", async () => {
  const prompt = buildBuchvideoCaptionPrompt({
    slides: SAMPLE_SLIDES,
    speakerTexts: SAMPLE_TEXTS,
    authorInstagram: "martina.autorin",
  });
  assert.match(prompt, /Hüter in Ausbildung/);
  assert.match(prompt, /@martina\.autorin/);
  assert.match(prompt, /Folie 1:/);

  const caption = await generateBuchvideoCaption({
    slides: SAMPLE_SLIDES,
    speakerTexts: SAMPLE_TEXTS,
    authorInstagram: "https://instagram.com/martina.autorin",
  });
  assert.match(caption.text, /Hüter in Ausbildung/);
  assert.match(caption.text, /@martina\.autorin/);
  assert.match(caption.text, /#bucharena/);
  assert.ok(caption.promptPreview && caption.promptPreview.length > 50);
});

test("renderSlidePngBuffer renders valid PNGs for slides 1..5 in 16:9 and 9:16", async () => {
  const aspects = ["16:9", "9:16"] as const;
  const slideNums = [1, 2, 3, 4, 5] as const;

  for (const aspect of aspects) {
    for (const slideNum of slideNums) {
      const buf = await renderSlidePngBuffer(SAMPLE_SLIDES, slideNum, aspect);
      assert.ok(buf.byteLength > 10_000, `Expected PNG size > 10KB for ${aspect} slide ${slideNum}`);
      // PNG magic bytes: 89 50 4E 47
      assert.equal(buf[0], 0x89);
      assert.equal(buf[1], 0x50);
      assert.equal(buf[2], 0x4e);
      assert.equal(buf[3], 0x47);
    }
  }
});

test("renderBuchvideoVariant produces valid H.264/AAC MP4 via FFmpeg", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "buchvideo-test-"));
  const testId = `test-proj-${Date.now()}`;
  const key1 = `${BUCHVIDEO_STORAGE_PREFIX}${testId}/audio/slide1.mp3`;
  const key5 = `${BUCHVIDEO_STORAGE_PREFIX}${testId}/audio/slide5.mp3`;

  try {
    const mp3_1 = path.join(tmpDir, "s1.mp3");
    const mp3_5 = path.join(tmpDir, "s5.mp3");

    // Generate two short synthetic MP3 audio files using local ffmpeg
    await execFileAsync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=0.8",
      "-c:a",
      "libmp3lame",
      "-q:a",
      "6",
      mp3_1,
    ]);
    await execFileAsync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=523:duration=0.8",
      "-c:a",
      "libmp3lame",
      "-q:a",
      "6",
      mp3_5,
    ]);

    const buf1 = await fs.readFile(mp3_1);
    const buf5 = await fs.readFile(mp3_5);
    await putBuchvideoAsset(key1, buf1, "audio/mpeg");
    await putBuchvideoAsset(key5, buf5, "audio/mpeg");

    const { buffer, durationSec } = await renderBuchvideoVariant(
      {
        id: testId,
        slides: SAMPLE_SLIDES,
        slideAudios: [
          {
            slideNumber: 1,
            storageKey: key1,
            fileName: "s1.mp3",
            mimeType: "audio/mpeg",
            sizeBytes: buf1.byteLength,
            durationSec: 0.8,
            uploadedBy: "test",
            uploadedAt: new Date().toISOString(),
          },
          null,
          null,
          null,
          {
            slideNumber: 5,
            storageKey: key5,
            fileName: "s5.mp3",
            mimeType: "audio/mpeg",
            sizeBytes: buf5.byteLength,
            durationSec: 0.8,
            uploadedBy: "test",
            uploadedAt: new Date().toISOString(),
          },
        ],
      },
      {
        key: "test_vertical",
        label: "Test 9:16",
        aspect: "9:16",
        slides: [1, 5],
      },
    );

    assert.ok(buffer.byteLength > 10_000);
    assert.ok(durationSec >= 3.5);

    const outMp4 = path.join(tmpDir, "verify.mp4");
    await fs.writeFile(outMp4, buffer);

    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,width,height",
      "-of",
      "json",
      outMp4,
    ]);
    const parsed = JSON.parse(stdout) as {
      streams: {
        codec_type: string;
        codec_name: string;
        width?: number;
        height?: number;
      }[];
    };

    const videoStream = parsed.streams.find((s) => s.codec_type === "video");
    const audioStream = parsed.streams.find((s) => s.codec_type === "audio");
    assert.ok(videoStream, "Expected video stream in output MP4");
    assert.ok(audioStream, "Expected audio stream in output MP4");
    assert.equal(videoStream.codec_name, "h264");
    assert.equal(videoStream.width, 1080);
    assert.equal(videoStream.height, 1920);
    assert.equal(audioStream.codec_name, "aac");
  } finally {
    await deleteBuchvideoAsset(key1);
    await deleteBuchvideoAsset(key5);
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
