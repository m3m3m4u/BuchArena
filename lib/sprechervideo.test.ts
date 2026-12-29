import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import {
  readSprechervideoBatch,
  readSprechervideoUploadForm,
} from "./sprechervideo-audio";
import { createSprechervideoSpeakerPdf } from "./sprechervideo-pdf";
import {
  renderSprecherSlidePngBuffer,
  renderSprechervideoVariant,
} from "./sprechervideo-render";
import {
  deleteSprechervideoAsset,
  isSafeSprechervideoKey,
  putSprechervideoAsset,
  SPRECHERVIDEO_STORAGE_PREFIX,
} from "./sprechervideo-storage";
import {
  buildCustomSprechervideoVariantSpec,
  canSendSprechervideoFeedback,
  createEmptySprechervideoSlideData,
  getMissingSprechervideoAudioSlides,
  getSprechervideoFileName,
  hasReviewableSprechervideo,
  SPRECHERVIDEO_SPOKEN_SLIDES,
  STANDARD_SPRECHERVIDEO_VARIANTS,
  type SprechervideoSlideData,
  type SprechervideoSlideNumber,
} from "./sprechervideo-types";
import {
  findOverlongSprechervideoSlide,
  findOverlongSprechervideoSpeakerText,
  sanitizeSprechervideoSlideData,
  sanitizeSprechervideoSpeakerTexts,
  SPRECHERVIDEO_SLIDE_TEXT_LIMITS,
  validateSprechervideoForSpeakerRelease,
} from "./sprechervideo-validation";
import { INSTA_4_5_SAFE_ZONE } from "./sprechervideo-slide-renderer";

const THERESA_SLIDES: SprechervideoSlideData = {
  zitat:
    "Wenn meine Stimme ein Gefühl wäre,\ndann wäre sie Atmosphäre,\nin der Tiefe und Emotionen spürbar werden",
  sprecherName: "Theresa Büscher",
  untertitel: "Sprecherin für Hörbuch & Voiceover",
  stimmeHeading: "Wie meine Stimme wirkt:",
  stimmePunkte: [
    "ruhig & präsent",
    "klar im Erzählen",
    "emotional, ohne Überzeichnung",
    "",
  ],
  geschichtenHeading: "Warum ich Geschichten liebe:",
  geschichtenPunkte: [
    "weil sie mich abtauchen lassen",
    "weil sie mich an andere Orte oder andere Welten entführen",
    "weil sie mir eine Pause im Alltag schenken",
    "",
  ],
  projekteHeading: "Aktuelle Projekte und Formate",
  projektePunkte: [
    "VoiceStage – Deine Hörbuch Bühne",
    "Arbeit am ersten vollständigen Hörbuch",
    "laufende Sprach- & Weiterentwicklung durch verschiedene Coachings & Workshops",
    "",
  ],
  zusammenfassungHeading: "Zusammenfassung",
  zusammenfassungPunkte: [
    "Theresa Büscher Voicemotion",
    "Sprecherin aus Nordhessen – seit 2025 nebenberuflich mit Leidenschaft und Herz dabei",
    "Lieblingsstoffe: Spannung & Emotion",
    "Erzähler- & Figurenstimme: unabhängig von Geschlecht und (Stimm-)Alter",
    "Mein Antrieb: meinen Lebenstraum als Sprecherin Wirklichkeit werden zu lassen",
  ],
};

const THERESA_TEXTS: [string, string, string, string, string] = [
  "Ich glaube, Stimmen funktionieren dann am besten, wenn sie nicht auffallen, sondern hineinziehen.",
  "Meine Stimme wirkt eher ruhig als laut. Sie drängt sich nicht in den Vordergrund, sondern trägt durch die Geschichte.",
  "Ich liebe Geschichten, weil sie mich abtauchen lassen – raus aus dem Kopf und rein in andere Welten.",
  "Mit der VoiceStage habe ich ein eigenes Format ins Leben gerufen, in dem Autor:innen ihre Bücher vorstellen können.",
  "Ich bin Theresa Büscher aus Nordhessen und Gründerin von Voicemotion – seit 2025 nebenberuflich mit Herz dabei.",
];

test("STANDARD_SPRECHERVIDEO_VARIANTS contains 1x 16:9 and 4x 9:16 variants for 5 slides", () => {
  assert.equal(STANDARD_SPRECHERVIDEO_VARIANTS.length, 5);
  const wide = STANDARD_SPRECHERVIDEO_VARIANTS.filter((v) => v.aspect === "16:9");
  const vertical = STANDARD_SPRECHERVIDEO_VARIANTS.filter(
    (v) => v.aspect === "9:16",
  );
  assert.equal(wide.length, 1);
  assert.equal(vertical.length, 4);
  assert.deepEqual(wide[0].slides, [1, 2, 3, 4, 5]);
  assert.deepEqual(
    vertical.map((v) => v.slides),
    [
      [1, 2, 3, 4, 5],
      [1, 2, 5],
      [1, 3, 5],
      [1, 4, 5],
    ],
  );
});

test("INSTA_4_5_SAFE_ZONE matches centered 4:5 window in 1080x1920", () => {
  assert.equal(INSTA_4_5_SAFE_ZONE.width, 1080);
  assert.equal(INSTA_4_5_SAFE_ZONE.height, 1350);
  assert.equal(INSTA_4_5_SAFE_ZONE.width / INSTA_4_5_SAFE_ZONE.height, 4 / 5);
  assert.equal(INSTA_4_5_SAFE_ZONE.y, (1920 - 1350) / 2);
});

test("buildCustomSprechervideoVariantSpec normalizes slides 1..5 and builds file names", () => {
  const custom = buildCustomSprechervideoVariantSpec(
    "9:16",
    [5, 1, 4, 5],
    "Projekte",
  );
  assert.deepEqual(custom.slides, [1, 4, 5]);
  assert.equal(custom.key, "custom_9x16_145");
  assert.match(
    getSprechervideoFileName("Theresa Büscher", custom),
    /Sprechervorstellung - Theresa Büscher \(9-16_F1-4-5\)\.mp4/,
  );
  assert.throws(() => buildCustomSprechervideoVariantSpec("9:16", [6]));
});

test("isSafeSprechervideoKey enforces sprechervideo-v1/ prefix and rejects traversal", () => {
  assert.equal(isSafeSprechervideoKey("sprechervideo-v1/abc/videos/v.mp4"), true);
  assert.equal(isSafeSprechervideoKey("buchvideo-v6/abc/videos/v.mp4"), false);
  assert.equal(isSafeSprechervideoKey("sprechervideo-v1/../secret.txt"), false);
  assert.equal(isSafeSprechervideoKey("sprechervideo-v1/\\bad"), false);
});

test("all 5 slides require audio recordings", () => {
  const a = { storageKey: "k" };
  assert.deepEqual(
    getMissingSprechervideoAudioSlides(
      SPRECHERVIDEO_SPOKEN_SLIDES,
      [a, a, a, a, a],
    ),
    [],
  );
  assert.deepEqual(
    getMissingSprechervideoAudioSlides(
      SPRECHERVIDEO_SPOKEN_SLIDES,
      [a, null, a, a, null],
    ),
    [2, 5],
  );
});

test("validation enforces per-slide text limits and speaker release rules", () => {
  assert.equal(findOverlongSprechervideoSlide(THERESA_SLIDES), undefined);
  assert.equal(findOverlongSprechervideoSpeakerText(THERESA_TEXTS), undefined);
  assert.equal(
    validateSprechervideoForSpeakerRelease(THERESA_SLIDES, THERESA_TEXTS),
    null,
  );
  assert.match(
    validateSprechervideoForSpeakerRelease(THERESA_SLIDES, [
      "1",
      "2",
      "3",
      "",
      "5",
    ]) ?? "",
    /Folie 4/,
  );

  const empty = createEmptySprechervideoSlideData();
  assert.equal(empty.stimmeHeading.length > 0, true);
  const sanitized = sanitizeSprechervideoSlideData({
    ...THERESA_SLIDES,
    sprecherName: "A".repeat(200),
  });
  assert.equal(sanitized.sprecherName.length, 80);

  const overlong: SprechervideoSlideData = {
    ...THERESA_SLIDES,
    stimmePunkte: [
      "X".repeat(110),
      "Y".repeat(110),
      "Z".repeat(110),
      "W".repeat(180),
    ],
  };
  assert.equal(
    findOverlongSprechervideoSlide(overlong),
    2,
    `Expected > ${SPRECHERVIDEO_SLIDE_TEXT_LIMITS[2]}`,
  );

  const texts = sanitizeSprechervideoSpeakerTexts(["1", "2", "3", "4", "5"]);
  assert.equal(texts.length, 5);
  assert.equal(
    hasReviewableSprechervideo({
      status: "rendered",
      renderedVideos: [{ status: "ready", storageKey: "x.mp4" }],
    }),
    true,
  );
  assert.equal(
    canSendSprechervideoFeedback({
      status: "published",
      renderedVideos: [{ status: "ready", storageKey: "x.mp4" }],
    }),
    true,
  );
});

test("readSprechervideoBatch accepts exactly 5 files or a ZIP with 1..5", async () => {
  const form5 = new FormData();
  [1, 2, 3, 4, 5].forEach((n) =>
    form5.set(`slide-${n}`, new File([`a${n}`], `${n}.mp3`)),
  );
  const parsed5 = await readSprechervideoUploadForm(
    new Request("https://example.test/audio", { method: "POST", body: form5 }),
  );
  const batch5 = await readSprechervideoBatch(parsed5);
  assert.deepEqual(
    batch5.map((r) => r.slide),
    [1, 2, 3, 4, 5],
  );

  const zip = new JSZip();
  [5, 2, 1, 4, 3].forEach((n) => zip.file(`clips/${n}.wav`, `w${n}`));
  const formZip = new FormData();
  formZip.set(
    "zip",
    new File(
      [await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })],
      "clips.zip",
    ),
  );
  const batchZip = await readSprechervideoBatch(formZip);
  assert.deepEqual(
    batchZip.map((r) => r.slide),
    [1, 2, 3, 4, 5],
  );

  zip.file("clips/6.wav", "extra");
  const formZip6 = new FormData();
  formZip6.set(
    "zip",
    new File(
      [await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })],
      "clips6.zip",
    ),
  );
  await assert.rejects(readSprechervideoBatch(formZip6), /genau die Dateien 1–5/);
});

test("createSprechervideoSpeakerPdf creates valid A4 PDF for 5 slides", async () => {
  const bytes = await createSprechervideoSpeakerPdf({
    slides: THERESA_SLIDES,
    speakerTexts: THERESA_TEXTS,
  });
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 1);
  assert.deepEqual(doc.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  assert.match(doc.getTitle() ?? "", /Theresa Büscher/);
});

test("renderSprecherSlidePngBuffer renders all 5 slides in 16:9 and 9:16 with no truncation (no-portrait fallback)", async () => {
  const slides: SprechervideoSlideNumber[] = [1, 2, 3, 4, 5];
  for (const aspect of ["16:9", "9:16"] as const) {
    for (const slideNum of slides) {
      const { buffer, shortened } = await renderSprecherSlidePngBuffer(
        THERESA_SLIDES,
        slideNum,
        aspect,
        { mode: "export" },
      );
      assert.ok(
        buffer.byteLength > 15_000,
        `Expected PNG > 15KB for ${aspect} slide ${slideNum}`,
      );
      assert.equal(buffer[0], 0x89);
      assert.equal(buffer[1], 0x50);
      assert.equal(
        shortened,
        false,
        `Expected no text truncation for Theresa sample on ${aspect} slide ${slideNum}`,
      );
    }
  }
});

test("renderSprechervideoVariant produces playable MP4s with FFmpeg for 16:9 and 9:16", async () => {
  const sampleAudioPath = path.join(
    process.cwd(),
    "public",
    "reel-v2",
    "default-music.mp3",
  );
  const fullMp3 = await fs.readFile(sampleAudioPath);
  const key = `${SPRECHERVIDEO_STORAGE_PREFIX}test-render/audio/sample.mp3`;
  await putSprechervideoAsset(key, fullMp3, "audio/mpeg");

  try {
    const mockAudio = (slideNumber: SprechervideoSlideNumber) => ({
      slideNumber,
      storageKey: key,
      fileName: "sample.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: fullMp3.byteLength,
      durationSec: 12,
      uploadedBy: "test",
      uploadedAt: new Date().toISOString(),
    });

    const project = {
      id: "test-render",
      slides: THERESA_SLIDES,
      slideAudios: [mockAudio(1), null, null, null, mockAudio(5)],
    };

    const landscape = await renderSprechervideoVariant(project, {
      key: "test_16x9",
      label: "Test 16:9",
      aspect: "16:9",
      slides: [1, 5],
    });
    assert.ok(landscape.buffer.byteLength > 20_000);
    assert.ok(landscape.durationSec >= 10);

    const portrait = await renderSprechervideoVariant(project, {
      key: "test_9x16",
      label: "Test 9:16",
      aspect: "9:16",
      slides: [1, 5],
    });
    assert.ok(portrait.buffer.byteLength > 20_000);
    assert.ok(portrait.durationSec >= 10);
  } finally {
    await deleteSprechervideoAsset(key);
  }
});
