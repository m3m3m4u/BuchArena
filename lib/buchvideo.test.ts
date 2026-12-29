import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { readBuchvideoBatch, readBuchvideoUploadForm } from "./buchvideo-audio";
import { createBuchvideoSpeakerPdf } from "./buchvideo-pdf";
import {
  buildBuchvideoCaptionPrompt,
  generateBuchvideoCaption,
} from "./buchvideo-caption-ai";
import {
  renderBuchvideoVariant,
  renderSlidePngBuffer,
  runBuchvideoExportProcess,
} from "./buchvideo-render";
import {
  BUCHVIDEO_STORAGE_PREFIX,
  deleteBuchvideoAsset,
  isSafeBuchvideoKey,
  putBuchvideoAsset,
} from "./buchvideo-storage";
import {
  buildCustomVariantSpec,
  BUCHVIDEO_SPEAKER_TEXT_LIMITS,
  BUCHVIDEO_SPOKEN_SLIDES,
  BUCHVIDEO_TEXT_LIMITS as limits,
  canSendBuchvideoFeedback,
  createEmptySlideData,
  getMissingBuchvideoAudioSlides,
  hasReviewableBuchvideo,
  STANDARD_VIDEO_VARIANTS,
  type BuchvideoSlideData,
} from "./buchvideo-types";
import { drawBuchvideoSlide, getSlideDimensions, type CanvasContextLike } from "./buchvideo-slide-renderer";
import { normalizeVideoForInstagram } from "./social-publisher-video";
import {
  applyBuchvideoAuthorSlide,
  BUCHVIDEO_SLIDE_TEXT_LIMIT,
  findOverlongSlide,
  findOverlongSpeakerText,
  getSlideTextLengths,
  hasBuchvideoAuthorSlideData,
  sanitizeSlideData,
  sanitizeSpeakerTexts,
  validateProjectForSpeakerRelease,
} from "./buchvideo-validation";

const execFileAsync = promisify(execFile);
const TEST_EXPORT_IDLE_TIMEOUT_MS = 8_000;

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
  assert.doesNotMatch(prompt, /Folie 5:|Mein Fazit:/);
  assert.match(prompt, /Zusammenfassung: Packender Einstieg/);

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

test("text limits match new drafts without cutting existing saved copy", () => {
  const inhalt = "A".repeat(limits.inhalt + 50);
  const legacy = { ...SAMPLE_SLIDES, inhalt };
  assert.equal(sanitizeSlideData({ inhalt }).inhalt.length, limits.inhalt);
  assert.equal(sanitizeSlideData({ buchtitel: "Neuer Titel" }, legacy).inhalt, inhalt);
  assert.equal(sanitizeSlideData({ inhalt: inhalt.slice(0, -2) }, legacy).inhalt.length, inhalt.length - 2);
});

test("visible text shares a 600-character budget per slide, separate from speaker text", () => {
  const slides = {
    ...SAMPLE_SLIDES,
    hauptfigur: "A".repeat(100),
    thema: "B".repeat(100),
    inhalt: "C".repeat(300),
    schwerpunkt: "D".repeat(100),
    autorDisplayName: "",
  };
  const lengths = getSlideTextLengths(slides);
  assert.equal(lengths[3], BUCHVIDEO_SLIDE_TEXT_LIMIT);
  assert.equal(lengths[4] - getSlideTextLengths({ ...slides, autorName: "" })[4], slides.autorName.length);
  assert.equal(findOverlongSlide(slides), undefined);
  const speakerTexts: typeof SAMPLE_TEXTS = [...SAMPLE_TEXTS];
  speakerTexts[2] = "E".repeat(600);
  assert.equal(validateProjectForSpeakerRelease(slides, speakerTexts), null);

  const overlong = sanitizeSlideData({ ...slides, inhalt: slides.inhalt + "C" });
  assert.equal(getSlideTextLengths(overlong)[3], BUCHVIDEO_SLIDE_TEXT_LIMIT + 1);
  assert.equal(findOverlongSlide(overlong), 3);
  assert.match(validateProjectForSpeakerRelease(overlong, SAMPLE_TEXTS) ?? "", /Folie 3.*600/);
});

test("narration allows 300 characters on slide 1, 600 on slides 2–4 and none on slide 5", () => {
  const intro = "A".repeat(300);
  const atLimit = "B".repeat(600);
  const speakerTexts = sanitizeSpeakerTexts([intro, atLimit, atLimit, atLimit, "Ignored legacy text"]);
  assert.equal(speakerTexts[4], "");
  assert.equal(findOverlongSpeakerText(speakerTexts), undefined);
  assert.equal(validateProjectForSpeakerRelease(SAMPLE_SLIDES, speakerTexts), null);

  const oldIntro = sanitizeSpeakerTexts([], [intro + "B", atLimit, atLimit, atLimit, atLimit]);
  assert.equal(oldIntro[0], intro + "B");
  assert.equal(findOverlongSpeakerText(oldIntro), 1);
  assert.match(validateProjectForSpeakerRelease(SAMPLE_SLIDES, oldIntro) ?? "", /Sprechertext auf Folie 1.*300/);
  const longSlide4 = sanitizeSpeakerTexts([intro, atLimit, atLimit, atLimit + "B"]);
  assert.equal(findOverlongSpeakerText(longSlide4), 4);
  assert.match(validateProjectForSpeakerRelease(SAMPLE_SLIDES, longSlide4) ?? "", /Sprechertext auf Folie 4.*600/);
  assert.equal(validateProjectForSpeakerRelease(SAMPLE_SLIDES, [intro, atLimit, atLimit, "", "old"]), "Bitte fülle den Sprechertext für Folie 4 aus.");
});

test("standard and custom variants only require audio for the selected spoken slides", () => {
  const audio = { storageKey: "recording" };
  const audios = [audio, audio, null, audio, null];
  assert.deepEqual(getMissingBuchvideoAudioSlides(STANDARD_VIDEO_VARIANTS[0].slides, audios), [3]);
  assert.deepEqual(getMissingBuchvideoAudioSlides([1, 4, 5], audios), []);
  assert.deepEqual(getMissingBuchvideoAudioSlides([5], []), []);
});

test("batch uploads preserve explicit slide assignments and ZIP entries are matched by number", async () => {
  const form = new FormData();
  [4, 2, 1, 3].forEach((slide) => form.set(`slide-${slide}`, new File([`recording-${slide}`], `file ${slide}.wav`)));
  const parsed = await readBuchvideoUploadForm(new Request("https://example.test/recordings", { method: "POST", body: form }));
  assert.deepEqual((await readBuchvideoBatch(parsed)).map(({ slide, file }) => [slide, file.name]),
    [1, 2, 3, 4].map((slide) => [slide, `file ${slide}.wav`]));
  parsed.delete("slide-3");
  await assert.rejects(readBuchvideoBatch(parsed), /Folie 3/);

  const zip = new JSZip();
  [4, 1, 3, 2].forEach((slide) => zip.file(`Aufnahmen/${slide}.mp3`, `${slide}`));
  const zipped = new FormData();
  const putZip = async () => zipped.set("zip", new File([await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })], "Aufnahmen.zip"));
  await putZip();
  const recordings = await readBuchvideoBatch(zipped);
  assert.deepEqual(await Promise.all(recordings.map(({ file }) => file.text())), ["1", "2", "3", "4"]);
  zip.file("Kopie/1.mp3", "duplicate");
  await putZip();
  await assert.rejects(readBuchvideoBatch(zipped), /genau die Dateien/);
});

test("speaker PDF fits on one A4 page and approval requires a finished MP4", async () => {
  const pdf = await PDFDocument.load(await createBuchvideoSpeakerPdf({ slides: SAMPLE_SLIDES, speakerTexts: SAMPLE_TEXTS }));
  assert.equal(pdf.getPageCount(), 1);
  assert.deepEqual(pdf.getPage(0).getSize(), { width: 595.28, height: 841.89 });
  assert.match(pdf.getTitle() ?? "", /Hüter in Ausbildung/);
  const ready = { status: "ready" as const, storageKey: "video.mp4" };
  assert.equal(hasReviewableBuchvideo({ status: "render_error", renderedVideos: [ready] }), true);
  assert.equal(hasReviewableBuchvideo({ status: "rendering", renderedVideos: [ready] }), false);
  assert.equal(hasReviewableBuchvideo({ status: "rendered", renderedVideos: [{ status: "ready" }] }), false);
  assert.equal(canSendBuchvideoFeedback({ status: "rendered", renderedVideos: [ready] }), true);
  assert.equal(canSendBuchvideoFeedback({ status: "published", renderedVideos: [ready] }), true);
  assert.equal(canSendBuchvideoFeedback({ status: "rendering", renderedVideos: [ready] }), false);
  assert.equal(canSendBuchvideoFeedback({ status: "render_error", renderedVideos: [] }), false);
});

test("speaker PDF fits full-length prose on one page and paginates long legacy texts", async () => {
  const prose = "In einer geheimnisvollen Bibliothek entdecken drei Geschwister die Geschichte ihrer Familie. ";
  const speakerTexts = sanitizeSpeakerTexts(BUCHVIDEO_SPOKEN_SLIDES.map((slide) => (
    prose.repeat(8).slice(0, BUCHVIDEO_SPEAKER_TEXT_LIMITS[slide])
  )));
  const slides = { ...SAMPLE_SLIDES, buchtitel: prose.slice(0, -1) };
  const full = await PDFDocument.load(await createBuchvideoSpeakerPdf({ slides, speakerTexts }));
  assert.equal(full.getPageCount(), 1);

  speakerTexts[1] = Array.from({ length: 60 }, (_, index) => `Absatz ${index + 1}: ${prose.trimEnd()}`).join("\n");
  const legacy = await PDFDocument.load(await createBuchvideoSpeakerPdf({ slides, speakerTexts }));
  assert.ok(legacy.getPageCount() > 1);
});

test("short and dense slide text fit both formats without collisions or undersized type", async () => {
  await renderSlidePngBuffer(SAMPLE_SLIDES, 1, "16:9"); // Register the export fonts.
  const sentence = "In einer geheimnisvollen Bibliothek entdecken drei Geschwister die Geschichte ihrer Familie und lernen, einander zu vertrauen. ";
  const dense = createEmptySlideData();
  for (const key of Object.keys(dense) as (keyof BuchvideoSlideData)[]) {
    if (key in limits && key !== "zusammenfassung" && key !== "erscheinungsjahr") {
      const field = key as Exclude<keyof BuchvideoSlideData, "coverImg" | "autorImg" | "zusammenfassung">;
      dense[field] = sentence.repeat(3).slice(0, limits[field]).trimEnd();
    }
  }
  const point = sentence.repeat(2).slice(0, limits.zusammenfassung).trimEnd();
  dense.zusammenfassung = [point, point, point, point];
  // The text fits under the per-slide cap even when individual field caps add up to more.
  dense.genre = dense.genre.slice(0, 120);
  dense.verlag = dense.verlag.slice(0, 100);
  dense.coverInfo = dense.coverInfo.slice(0, 130);
  dense.hauptfigur = dense.hauptfigur.slice(0, 120);
  dense.thema = dense.thema.slice(0, 100);
  dense.inhalt = dense.inhalt.slice(0, 260);
  dense.schwerpunkt = dense.schwerpunkt.slice(0, 120);
  const short = {
    ...createEmptySlideData(),
    buchtitel: "Hinter den Sternen",
    autorName: "Johann Winter",
    genre: "Mystery",
    verlag: "BuchArena",
    coverInfo: "Aquarell",
    besonderheit: "Leise Spannung",
    hauptfigur: "Marta",
    thema: "Freundschaft",
    inhalt: "Eine Nacht am See",
    schwerpunkt: "Neubeginn",
    autorHerkunft: "Österreich",
    autorBeruf: "Autor",
    autorStil: "Bildhaft",
    autorMotivation: "Neugier",
    zusammenfassung: ["Atmosphärisch", "Überraschend", "Vielschichtig", "Geheimnisvoll"],
  } satisfies BuchvideoSlideData;
  const empty = { ...createEmptySlideData(), erscheinungsjahr: "" };
  const sparse = {
    ...empty,
    genre: "Mystery",
    verlag: "  ",
    hauptfigur: "Marta",
    inhalt: "\n\t",
    autorHerkunft: " ",
    autorStil: "Bildhaft",
    zusammenfassung: ["Ein unerwarteter Neubeginn", "", "", ""],
  } satisfies BuchvideoSlideData;
  const expectedSparseTexts = {
    2: ["Auf einen Blick", "Genre:", "Mystery"],
    3: ["Worum geht’s?", "Hauptfigur:", "Marta"],
    4: ["Die Autorin", "Schreibstil:", "Bildhaft"],
  };
  const photo = createCanvas(120, 160);
  const illustration = createCanvas(112, 140);
  const logo = createCanvas(180, 180);

  for (const aspect of ["16:9", "9:16"] as const) {
    const { width, height } = getSlideDimensions(aspect);
    for (const slide of [1, 2, 3, 4, 5] as const) {
      const context = createCanvas(width, height).getContext("2d");
      const bounds: { left: number; right: number; top: number; bottom: number; text: string }[] = [];
      let chairBounds: { centerX: number; bottom: number } | undefined;
      let logoBounds: { left: number; top: number; bottom: number } | undefined;
      let shortBodyBottom = 0;
      const canvas = new Proxy(context, {
        get(_, key) {
          if (key === "drawImage") {
            return (image: unknown, ...coords: number[]) => {
              if (image === illustration) {
                const [x, y, w, h] = coords.slice(4);
                chairBounds = { centerX: x + w / 2, bottom: y + h };
              } else if (image === logo) {
                const [x, y, , h] = coords;
                logoBounds = { left: x, top: y, bottom: y + h };
              }
            };
          }
          if (key === "fillText") {
            return (text: string, x: number, y: number, maxWidth?: number) => {
              const { width: advance, actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(text);
              const textWidth = Math.min(advance, maxWidth ?? advance);
              const left = context.textAlign === "center" ? x - textWidth / 2 : x;
              bounds.push({ left, right: left + textWidth, top: y - actualBoundingBoxAscent, bottom: y + actualBoundingBoxDescent, text });
              assert.ok(Number(context.font.match(/(\d+)px/)?.[1]) >= 32, text);
              assert.match(context.font, /px "Century Gothic", "?BuchvideoJost"?, sans-serif$/, text);
            };
          }
          const value = Reflect.get(context, key);
          return typeof value === "function" ? value.bind(context) : value;
        },
        set(_, key, value) {
          return Reflect.set(context, key, value);
        },
      }) as unknown as CanvasContextLike;

      const tooLong = { ...dense, inhalt: "W".repeat(900), autorMotivation: "W".repeat(900) };
      const dataSets = [short, dense, tooLong];
      if (slide === 2 || slide === 3 || slide === 4) dataSets.push(sparse, empty);
      if (slide === 5) dataSets.push(sparse);
      for (const data of dataSets) {
        bounds.length = 0;
        const shortened = drawBuchvideoSlide(canvas, data, slide, aspect, {
          bgContent: illustration, coverImg: photo, autorImg: photo, logo,
        });
        const scenario = `${aspect}, slide ${slide}`;
        if (data !== tooLong) {
          assert.equal(shortened, false, `${scenario}: ${bounds.filter(({ text }) => text.endsWith("…")).map(({ text }) => text).join(", ")}`);
        }
        else if (slide === 3 || slide === 4) assert.equal(shortened, true, scenario);
        if (data === short && slide !== 1 && aspect === "16:9") {
          assert.ok(Math.max(...bounds.map(({ bottom }) => bottom)) >= height * 0.6, scenario);
        }
        if (aspect === "9:16" && slide !== 1) {
          const text = bounds.filter(({ text }) => text !== "mehr auf BuchArena.org");
          const logoBox = logoBounds;
          assert.ok(logoBox && text.every((line) => line.right <= logoBox.left || line.top >= logoBox.bottom), `${scenario}: text does not overlap the logo`);
          if (data === short || data === sparse) {
            const [heading, ...body] = text;
            assert.ok(heading.right < logoBox.left, `${scenario}: heading is left of the logo`);
            assert.ok(Math.abs((heading.top + heading.bottom - logoBox.top - logoBox.bottom) / 2) < 20, `${scenario}: heading aligns with the logo center`);
            if (slide !== 4) {
              assert.ok(body[0].top >= 526 && body[0].top < 560, `${scenario}: short text retains its position`);
              assert.ok(body.every(({ top }, index) => !index || top - body[index - 1].bottom < 100), `${scenario}: no excessive row gaps`);
            }
          }
          const lastLineBottom = Math.max(...text.map(({ bottom }) => bottom));
          if (data === short) shortBodyBottom = lastLineBottom;
          if (data === dense) assert.ok(lastLineBottom > shortBodyBottom, `${scenario}: more content extends downward`);
          if (slide !== 4) assert.ok(lastLineBottom < height - 586, `${scenario}: content stays above the chair`);
        }
        if (slide === 2 || slide === 3 || slide === 4) {
          if (data === sparse) assert.deepEqual(bounds.map(({ text }) => text), expectedSparseTexts[slide], scenario);
          if (data === empty) assert.deepEqual(bounds.map(({ text }) => text), expectedSparseTexts[slide].slice(0, 1), scenario);
        }
        if (slide === 4 && data === short) {
          assert.ok(bounds.some(({ text }) => text === "Johann Winter"), "The name from slide 1 should still appear");
        }
        if (slide === 5) {
          const footer = bounds.find(({ text }) => text === "mehr auf BuchArena.org");
          assert.ok(footer && chairBounds, scenario);
          assert.equal((footer.left + footer.right) / 2, chairBounds.centerX, scenario);
          assert.ok(footer.top > chairBounds.bottom && footer.top - chairBounds.bottom < 40, scenario);
        }
        if (slide === 3 && aspect === "16:9" && data !== sparse && data !== empty) {
          const labels = ["Hauptfigur:", "Thema:", "Inhalt:", "Schwerpunkt:"];
          const headings = bounds.filter(({ text }) => labels.includes(text));
          assert.deepEqual(headings.map(({ text }) => text), labels);
          assert.ok(headings.every(({ left }) => left === headings[0].left));
          assert.ok(headings.every(({ top }, index) => index === 0 || top > headings[index - 1].bottom));
          if (data === short) {
            const lastLineBottom = Math.max(...bounds.map(({ bottom }) => bottom));
            assert.ok(lastLineBottom >= height * 0.78 && lastLineBottom <= height * 0.85, scenario);
          }
        }
        bounds.forEach((rect, index) => {
          assert.ok(rect.left >= 0 && rect.top >= 0 && rect.right <= width && rect.bottom <= height, `${scenario}: ${rect.text}`);
          assert.ok(!bounds.slice(index + 1).some((other) =>
            rect.left < other.right && other.left < rect.right &&
            rect.top < other.bottom && other.top < rect.bottom
          ), `${scenario}: overlapping text near ${rect.text}`);
        });
      }
    }
  }
});

test("the title slide fits the gold frame to the full cover without a white inset", () => {
  const colors = ["#dd0000", "#00cc00", "#0000bb", "#a04010"];
  const coverPixels = [[221, 0, 0, 255], [0, 204, 0, 255], [0, 0, 187, 255], [160, 64, 16, 255]];
  const gold = [255, 192, 0, 255];

  for (const aspect of ["16:9", "9:16"] as const) {
    const { width, height } = getSlideDimensions(aspect);
    const centerX = aspect === "16:9" ? 370 : 540;
    const innerWidth = aspect === "16:9" ? 486 : 466;
    const innerHeight = aspect === "16:9" ? 726 : 636;
    const context = createCanvas(width, height).getContext("2d");
    const pixel = (x: number, y: number) => [...context.getImageData(Math.floor(x), Math.floor(y), 1, 1).data];

    for (const [coverWidth, coverHeight] of [[100, 200], [200, 200], [200, 100]]) {
      const cover = createCanvas(coverWidth, coverHeight);
      const coverContext = cover.getContext("2d");
      const halfWidth = coverWidth / 2;
      const halfHeight = coverHeight / 2;
      colors.forEach((color, index) => {
        coverContext.fillStyle = color;
        coverContext.fillRect((index % 2) * halfWidth, Math.floor(index / 2) * halfHeight, halfWidth, halfHeight);
      });
      drawBuchvideoSlide(context as unknown as CanvasContextLike, SAMPLE_SLIDES, 1, aspect, { coverImg: cover });

      const scale = Math.min(innerWidth / coverWidth, innerHeight / coverHeight);
      const left = centerX - halfWidth * scale;
      const right = centerX + halfWidth * scale;
      const coverColumn = context.getImageData(centerX, 0, 1, height).data;
      const frameTop = coverColumn.findIndex((channel, index) => index % 4 === 0 && channel === gold[0]
        && coverColumn[index + 1] === gold[1] && coverColumn[index + 2] === gold[2]) / 4;
      const top = frameTop + 7;
      const bottom = top + coverHeight * scale;
      const centerY = (top + bottom) / 2;
      if (aspect === "9:16") assert.ok(frameTop > height * 0.20, "The portrait cover is positioned lower");
      assert.deepEqual([
        pixel(left + 2, top + 2), pixel(right - 2, top + 2),
        pixel(left + 2, bottom - 2), pixel(right - 2, bottom - 2),
      ], coverPixels, `${aspect}: cover reaches all inner corners of the frame`);
      assert.deepEqual([
        pixel(left - 3, centerY), pixel(right + 3, centerY), pixel(centerX, top - 3), pixel(centerX, bottom + 3),
      ], [gold, gold, gold, gold], `${aspect}: frame follows the cover edges`);
    }
  }
});

test("the slides share a chair inset per format and slide 4 replaces it with the author photo", () => {
  const illustration = createCanvas(120, 150);
  const illustrationContext = illustration.getContext("2d");
  illustrationContext.fillStyle = "#ff00ff";
  illustrationContext.fillRect(0, 0, illustration.width, illustration.height);

  const { width, height } = getSlideDimensions("16:9");
  const context = createCanvas(width, height).getContext("2d");
  const canvas = context as unknown as CanvasContextLike;
  for (const slide of [2, 3, 4, 5] as const) {
    drawBuchvideoSlide(canvas, SAMPLE_SLIDES, slide, "16:9", { bgContent: illustration });
    assert.deepEqual([...context.getImageData(1200, 735, 1, 1).data], [255, 0, 255, 255], `slide ${slide}`);
    assert.deepEqual([...context.getImageData(1859, 735, 1, 1).data], [255, 0, 255, 255]);
    assert.deepEqual([...context.getImageData(1910, 735, 1, 1).data], [255, 255, 255, 255]);
    assert.deepEqual([...context.getImageData(1650, 1060, 1, 1).data], [255, 255, 255, 255]);
  }

  drawBuchvideoSlide(canvas, SAMPLE_SLIDES, 4, "16:9", {
    bgContent: illustration,
    autorImg: createCanvas(120, 160),
  });
  assert.notDeepEqual([...context.getImageData(1430, 735, 1, 1).data], [255, 0, 255, 255]);

  const portrait = createCanvas(height, width).getContext("2d");
  const portraitCanvas = portrait as unknown as CanvasContextLike;
  drawBuchvideoSlide(portraitCanvas, SAMPLE_SLIDES, 2, "9:16", { bgContent: illustration });
  assert.deepEqual([...portrait.getImageData(540, 1730, 1, 1).data], [255, 0, 255, 255]);
  const chair = portrait.getImageData(250, 1334, 580, 510).data;
  for (const slide of [3, 4, 5] as const) {
    drawBuchvideoSlide(portraitCanvas, SAMPLE_SLIDES, slide, "9:16", { bgContent: illustration });
    assert.deepEqual(portrait.getImageData(250, 1334, 580, 510).data, chair, `portrait slide ${slide}`);
  }
  drawBuchvideoSlide(portraitCanvas, SAMPLE_SLIDES, 4, "9:16", {
    bgContent: illustration,
    autorImg: createCanvas(120, 160),
  });
  assert.deepEqual([...portrait.getImageData(540, 1730, 1, 1).data], [255, 255, 255, 255]);
});

test("the author photo can be added, retained on partial edits and removed", async () => {
  const photo = createCanvas(120, 160);
  const photoContext = photo.getContext("2d");
  photoContext.fillStyle = "#ff00ff";
  photoContext.fillRect(0, 0, photo.width, photo.height);

  const autorImg = photo.toDataURL("image/png");
  const withPhoto = sanitizeSlideData({ autorImg }, SAMPLE_SLIDES);
  assert.equal(sanitizeSlideData({}, withPhoto).autorImg, autorImg);
  const withoutPhoto = sanitizeSlideData({ autorImg: null }, withPhoto);
  assert.equal(withoutPhoto.autorImg, undefined);
  assert.equal(validateProjectForSpeakerRelease(withoutPhoto, SAMPLE_TEXTS), null);

  const previews = [
    { aspect: "16:9", x: 1600, y: 450 },
    { aspect: "9:16", x: 540, y: 700 },
  ] as const;
  for (const { aspect, x, y } of previews) {
    const rendered = await loadImage(await renderSlidePngBuffer(withPhoto, 4, aspect));
    const canvas = createCanvas(1, 1);
    const context = canvas.getContext("2d");
    context.drawImage(rendered, -x, -y);
    assert.deepEqual([...context.getImageData(0, 0, 1, 1).data], [255, 0, 255, 255]);

    const renderedWithoutPhoto = await renderSlidePngBuffer(withoutPhoto, 4, aspect);
    assert.deepEqual(renderedWithoutPhoto, await renderSlidePngBuffer(SAMPLE_SLIDES, 4, aspect));
  }
});

test("the MP4 process can exceed its idle limit while encoding new frames", async () => {
  await runBuchvideoExportProcess(process.execPath, ["-e", `
    let frame = 0;
    console.log("frame=" + ++frame);
    const timer = setInterval(() => {
      console.log("frame=" + ++frame);
      if (frame === 10) clearInterval(timer);
    }, 1000);
  `], TEST_EXPORT_IDLE_TIMEOUT_MS);
});

test("the MP4 process stops on stalled frames and distinguishes FFmpeg exit 255", async () => {
  await assert.rejects(runBuchvideoExportProcess(process.execPath, ["-e", `
    console.log("frame=2");
    setInterval(() => console.log("frame=2"), 1000);
  `], TEST_EXPORT_IDLE_TIMEOUT_MS), /kein neues Bild verarbeitet \(2 Bilder/);
  await assert.rejects(
    runBuchvideoExportProcess(process.execPath, ["-e", "process.exitCode = 255;"], TEST_EXPORT_IDLE_TIMEOUT_MS),
    /FFmpeg wurde unterbrochen \(Status 255/,
  );
});

test("MP4 export trims trailing MP3 silence, holds the slide, crossfades and shows a silent ending", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "buchvideo-test-"));
  const testId = `test-proj-${Date.now()}`;
  const audioKey = `${BUCHVIDEO_STORAGE_PREFIX}${testId}/audio/slide1.mp3`;

  try {
    const mp3 = path.join(tmpDir, "slide1.mp3");

    // Two audible phrases with a pause between them and 2.4 s of silence at the end.
    await execFileAsync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=1.35,volume=volume=0:enable='between(t,0.45,0.99)':eval=frame,apad=pad_dur=2.4",
      "-c:a",
      "libmp3lame",
      "-q:a",
      "6",
      mp3,
    ]);

    const recording = await fs.readFile(mp3);
    await putBuchvideoAsset(audioKey, recording, "audio/mpeg");

    const { buffer, durationSec } = await renderBuchvideoVariant(
      {
        id: testId,
        slides: SAMPLE_SLIDES,
        slideAudios: [
          {
            slideNumber: 1,
            storageKey: audioKey,
            fileName: "s1.mp3",
            mimeType: "audio/mpeg",
            sizeBytes: recording.byteLength,
            durationSec: 3.75,
            uploadedBy: "test",
            uploadedAt: new Date().toISOString(),
          },
          null,
          null,
          null,
          {
            slideNumber: 5,
            storageKey: `${BUCHVIDEO_STORAGE_PREFIX}${testId}/audio/legacy-slide5.mp3`,
            fileName: "s5.mp3",
            mimeType: "audio/mpeg",
            sizeBytes: 100,
            durationSec: 22,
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
    assert.ok(Math.abs(durationSec - 8.55) < 0.06, `Unexpected video duration: ${durationSec}`);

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

    const igCheck = await normalizeVideoForInstagram(buffer, "buchvideo.mp4");
    assert.equal(
      igCheck.action,
      "keep",
      `Expected Instagram keep, got ${igCheck.action}: ${igCheck.reasons.join(", ")}`,
    );

    const { stdout: pcm } = await execFileAsync("ffmpeg", [
      "-v", "error", "-i", outMp4, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1",
    ], { encoding: "buffer" });
    function peakBetween(fromSec: number, toSec: number) {
      let peak = 0;
      for (let offset = Math.round(fromSec * 8000) * 2; offset < Math.round(toSec * 8000) * 2; offset += 2) {
        peak = Math.max(peak, Math.abs(pcm.readInt16LE(offset)));
      }
      return peak;
    }
    assert.ok(peakBetween(0.3, 0.5) > 500, "Expected the first phrase");
    assert.ok(peakBetween(0.8, 1.05) < 50, "Expected the pause between phrases");
    assert.ok(peakBetween(1.3, 1.49) > 500, "Expected the second phrase after the pause");
    assert.ok(peakBetween(1.6, 8.5) < 50, "The hold, transition and summary must be silent");

    async function frameAt(timeSec: number) {
      const { stdout: pixels } = await execFileAsync("ffmpeg", [
        "-v", "error", "-ss", String(timeSec), "-i", outMp4, "-frames:v", "1",
        "-vf", "scale=48:84", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1",
      ], { encoding: "buffer" });
      assert.equal(pixels.length, 48 * 84 * 3);
      return pixels;
    }
    const [opening, held, blending, summary, finalFrame] = await Promise.all(
      [0.4, 2.5, 3.05, 3.65, 8.5].map(frameAt),
    );
    function averageDifference(first: Uint8Array, second: Uint8Array) {
      return first.reduce((sum, pixel, i) => sum + Math.abs(pixel - second[i]), 0) / first.length;
    }
    const halfway = opening.map((pixel, i) => Math.round((pixel + summary[i]) / 2));
    assert.ok(averageDifference(opening, held) < 1, "Opening remains fully visible for a second after narration");
    assert.ok(averageDifference(opening, summary) > 10, "Opening and summary must be distinct");
    assert.ok(averageDifference(blending, halfway) < 3, "Mid-transition frame should blend the two slides");
    assert.ok(averageDifference(summary, finalFrame) < 1, "Summary remains visible through the last frame");
  } finally {
    await deleteBuchvideoAsset(audioKey);
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("the full landscape export keeps a constant frame rate across all four transitions", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "buchvideo-landscape-test-"));
  const id = path.basename(tmpDir);
  const audioKey = `${BUCHVIDEO_STORAGE_PREFIX}${id}/audio/narration.wav`;

  try {
    const wav = path.join(tmpDir, "narration.wav");
    await execFileAsync("ffmpeg", [
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=0.6", wav,
    ]);
    const narration = await fs.readFile(wav);
    await putBuchvideoAsset(audioKey, narration, "audio/wav");

    const exportResult = await renderBuchvideoVariant({
      id,
      slides: SAMPLE_SLIDES,
      slideAudios: BUCHVIDEO_SPOKEN_SLIDES.map((slideNumber) => ({
        slideNumber, storageKey: audioKey, fileName: "narration.wav", mimeType: "audio/wav",
        sizeBytes: narration.byteLength, durationSec: 0.6, uploadedBy: "test", uploadedAt: new Date().toISOString(),
      })),
    }, STANDARD_VIDEO_VARIANTS[0]);

    const output = path.join(tmpDir, "verify.mp4");
    await fs.writeFile(output, exportResult.buffer);
    const { stdout } = await execFileAsync("ffprobe", [
      "-v", "error", "-select_streams", "v:0",
      "-show_entries", "stream=width,height,r_frame_rate,avg_frame_rate,duration", "-of", "json", output,
    ]);
    const [video] = JSON.parse(stdout).streams;
    assert.equal(video.width, 1920);
    assert.equal(video.height, 1080);
    assert.equal(video.r_frame_rate, "30/1");
    assert.equal(video.avg_frame_rate, "30/1");
    assert.ok(Math.abs(Number(video.duration) - 16.2) < 0.06, `Unexpected video duration: ${video.duration}`);
    assert.ok(Math.abs(exportResult.durationSec - Number(video.duration)) < 0.06, "Video and muxed duration must match");
  } finally {
    await deleteBuchvideoAsset(audioKey);
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test("a landscape export of slide 5 alone lasts five seconds with no recording", async () => {
  const { durationSec } = await renderBuchvideoVariant(
    { id: "silent-summary", slides: SAMPLE_SLIDES, slideAudios: [] },
    buildCustomVariantSpec("16:9", [5]),
  );
  assert.ok(Math.abs(durationSec - 5) <= 0.04, `Unexpected duration: ${durationSec}`);
});

test("hasBuchvideoAuthorSlideData detects populated Slide 4 data or speaker text", () => {
  const emptySlides = createEmptySlideData();
  assert.equal(
    hasBuchvideoAuthorSlideData({
      slides: { ...emptySlides, buchtitel: "Titel", autorName: "Max Mustermann" },
      speakerTexts: ["Intro", "Fakten", "Inhalt", "", ""],
    }),
    false,
  );
  assert.equal(
    hasBuchvideoAuthorSlideData({
      slides: { ...emptySlides, autorHerkunft: "Wien" },
      speakerTexts: ["", "", "", "", ""],
    }),
    true,
  );
  assert.equal(
    hasBuchvideoAuthorSlideData({
      slides: { ...emptySlides, autorImg: "data:image/jpeg;base64,abc" },
      speakerTexts: ["", "", "", "", ""],
    }),
    true,
  );
  assert.equal(
    hasBuchvideoAuthorSlideData({
      slides: emptySlides,
      speakerTexts: ["", "", "", "Autor-Text", ""],
    }),
    true,
  );
});

test("applyBuchvideoAuthorSlide copies only Slide 4 fields and optional Slide 4 speaker text", () => {
  const currentSlides: BuchvideoSlideData = {
    ...createEmptySlideData(),
    buchtitel: "Mein zweites Buch",
    untertitel: "Band 2",
    autorName: "Martina Zöchinger",
    coverImg: "data:image/jpeg;base64,cover2",
    genre: "Fantasy",
    hauptfigur: "Neue Figur",
    zusammenfassung: ["A", "B", "C", "D"],
  };
  const currentTexts: [string, string, string, string, string] = [
    "Intro 2",
    "Fakten 2",
    "Inhalt 2",
    "Bestehender Text 4",
    "",
  ];
  const sourceSlides: BuchvideoSlideData = {
    ...SAMPLE_SLIDES,
    autorHeading: "Die Autorin",
    autorDisplayName: "",
    autorImg: "data:image/jpeg;base64,author1",
  };
  const sourceTexts: [string, string, string, string, string] = [
    "Intro 1",
    "Fakten 1",
    "Inhalt 1",
    "Übernommen 4",
    "",
  ];

  // With speaker text included
  const withSpeaker = applyBuchvideoAuthorSlide(
    currentSlides,
    currentTexts,
    { slides: sourceSlides, speakerTexts: sourceTexts },
    { includeSpeakerText: true },
  );
  assert.equal(withSpeaker.slides.buchtitel, "Mein zweites Buch");
  assert.equal(withSpeaker.slides.coverImg, "data:image/jpeg;base64,cover2");
  assert.equal(withSpeaker.slides.hauptfigur, "Neue Figur");
  assert.deepEqual(withSpeaker.slides.zusammenfassung, ["A", "B", "C", "D"]);
  assert.equal(withSpeaker.slides.autorHeading, "Die Autorin");
  assert.equal(withSpeaker.slides.autorDisplayName, "Martina Zöchinger");
  assert.equal(withSpeaker.slides.autorImg, "data:image/jpeg;base64,author1");
  assert.equal(withSpeaker.slides.autorHerkunft, SAMPLE_SLIDES.autorHerkunft);
  assert.equal(withSpeaker.slides.autorBeruf, SAMPLE_SLIDES.autorBeruf);
  assert.equal(withSpeaker.slides.autorStil, SAMPLE_SLIDES.autorStil);
  assert.equal(withSpeaker.slides.autorMotivation, SAMPLE_SLIDES.autorMotivation);
  assert.deepEqual(withSpeaker.speakerTexts, [
    "Intro 2",
    "Fakten 2",
    "Inhalt 2",
    "Übernommen 4",
    "",
  ]);

  // Without speaker text included
  const withoutSpeaker = applyBuchvideoAuthorSlide(
    currentSlides,
    currentTexts,
    { slides: sourceSlides, speakerTexts: sourceTexts },
    { includeSpeakerText: false },
  );
  assert.equal(withoutSpeaker.speakerTexts[3], "Bestehender Text 4");

  // Source with empty Slide 4 speaker text preserves current speakerTexts[3]
  const emptySourceSpeaker = applyBuchvideoAuthorSlide(
    currentSlides,
    currentTexts,
    { slides: sourceSlides, speakerTexts: ["", "", "", "   ", ""] },
    { includeSpeakerText: true },
  );
  assert.equal(emptySourceSpeaker.speakerTexts[3], "Bestehender Text 4");
});
