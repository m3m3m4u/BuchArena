import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createCanvas } from "@napi-rs/canvas";
import {
  buildReelInfoTxt,
  buildReelTxtFileName,
  buildReelVideoFileName,
} from "./reel-export-utils";
import {
  createFeatheredGrayscaleCanvas,
  drawReelSlide,
  REEL_CONTENT_MAX_Y,
  REEL_FOOTER_TEXT,
  REEL_FOOTER_X,
  REEL_FOOTER_Y,
  REEL_HEIGHT,
  REEL_WIDTH,
  type ReelCanvasContextLike,
} from "./reel-slide-renderer";
import {
  computeReelContentHash,
  createEmptyReelSlideData,
  getReelAuthorLabel,
  getReelAuthorSlideHeading,
  getReelCoverCreditLine,
  type ReelSlideData,
} from "./reel-types";
import {
  REEL_TOTAL_DURATION_SEC,
  renderReelMp4,
  renderReelSlidePngBuffer,
} from "./reel-video-render";
import { normalizeVideoForInstagram } from "./social-publisher-video";

const execFileAsync = promisify(execFile);

const SAMPLE_REEL: ReelSlideData = {
  buchtitel: "Hüter – Die Ausbildung beginnt",
  untertitel: "Eine Episode endet. Eine neue beginnt.",
  autorName: "Martina Zöchinger",
  geschlecht: "Autorin",
  erscheinungsjahr: "2026",
  genre: "Fantasy, Spiritualität",
  verlag: "Independently published",
  coverDesign: "",
  hintergrund: "basiert auf einer wahren Begebenheit",
  thema: "Tod & Jenseits",
  hauptfigur: "ein Verstorbener auf dem Weg zum Hüter",
  inhalte: "Wahrheitssuche, Prüfungen",
  autorHerkunft: "Österreich, Steiermark",
  autorBeruf: "Mutter, Medienfachfrau, Mentaltrainerin",
  autorStil: "authentisch, autobiografisch",
};

const DENSE_REEL: ReelSlideData = {
  buchtitel: "Inspektor Knatterfeld: Der Heiratsschwindler von Mallorca",
  untertitel: "Eine KI, die mit der Zukunft kommuniziert und die Gegenwart bedroht",
  autorName: "Kerstin Stefanie Rothenbächer",
  geschlecht: "Autoren",
  erscheinungsjahr: "Neuauflage",
  genre: "Fantasy, Science Fiction, Schwarzer Humor, Action",
  verlag: "Selfpublishing (BoD – Books on Demand)",
  coverDesign: "A☥T Design Thomas Roth-Berghofer",
  hintergrund: "basiert auf Biografie Else Lasker-Schülers, aber fiktional erweitert",
  thema: "üble Geheimdienstmachenschaften, Dichterkonkurrenz, elisabethanisches England",
  hauptfigur: "William M. Murdoch, Erster Offizier der Titanic, in der Unglücksnacht am Steuer",
  inhalte: "Mallorca, Hochzeit, Heiratsschwindler, Freundschaft, Reise, Geheimnisse, skurrile Figuren, Spannung, Herz",
  autorHerkunft: "Bremen (Deutschland), lebt jetzt in Peru",
  autorBeruf: "Autorin, Bookerin, Festival Produktionsleiterin",
  autorStil: "Humorvolle, genüsslich erzählte Krimikomödie mit Ensemblecharakter, trockener Situationskomik und liebevoller Ironie",
};

const SPARSE_REEL: ReelSlideData = {
  ...createEmptyReelSlideData(),
  buchtitel: "HEINRICH",
  autorName: "Martina Zöchinger",
  geschlecht: "Autor",
  erscheinungsjahr: "2026",
  genre: "Thriller",
  thema: "Mut",
  hauptfigur: "Heinrich",
  inhalte: "Spannung",
};

test("author label grammar helpers handle Autorin, Autor, Autoren, and custom values", () => {
  assert.equal(getReelAuthorLabel(undefined), "Autorin");
  assert.equal(getReelAuthorLabel("  Autor  "), "Autor");
  assert.equal(getReelAuthorSlideHeading("Autorin"), "Über die Autorin");
  assert.equal(getReelAuthorSlideHeading("Autor"), "Über den Autor");
  assert.equal(getReelAuthorSlideHeading("Autoren"), "Über die Autoren");
  assert.equal(getReelAuthorSlideHeading("Autorinnen"), "Über die Autorinnen");
  assert.equal(getReelAuthorSlideHeading("Herausgeberin"), "Über die Herausgeberin");
  assert.equal(getReelAuthorSlideHeading("Schriftsteller"), "Über den Schriftsteller");
  assert.equal(getReelAuthorSlideHeading("Duo"), "Über Duo");

  assert.equal(
    getReelCoverCreditLine({ geschlecht: "Autoren", autorName: "A & B" }),
    "Autoren & Coverdesign: A & B",
  );
  assert.equal(
    getReelCoverCreditLine({ geschlecht: "Autor", autorName: "Max", coverDesign: "Lisa Art" }),
    "Coverdesign: Lisa Art",
  );
});

test("computeReelContentHash changes when slide fields or music track change", () => {
  const h1 = computeReelContentHash(SAMPLE_REEL, null);
  const h2 = computeReelContentHash({ ...SAMPLE_REEL, geschlecht: "Autoren" }, null);
  const h3 = computeReelContentHash(SAMPLE_REEL, "track123");
  assert.equal(h1, computeReelContentHash(SAMPLE_REEL, null));
  assert.notEqual(h1, h2);
  assert.notEqual(h1, h3);
});

test("buildReelInfoTxt includes Title, Author, Instagram handle, and Beschreibung", () => {
  const txt = buildReelInfoTxt({
    bookTitle: "Mein Buch",
    author: "Max & Moritz",
    geschlecht: "Autoren",
    instagram: "https://instagram.com/max.moritz/",
    beschreibung: "Eine spannende Geschichte über Zusammenhalt.",
    genre: "Abenteuer",
  });
  assert.match(txt, /^Titel: Mein Buch$/m);
  assert.match(txt, /^Autoren: Max & Moritz$/m);
  assert.match(txt, /^Instagram-Account: @max\.moritz$/m);
  assert.match(txt, /Eine spannende Geschichte über Zusammenhalt\./);
  assert.match(txt, /bucharena\.org/i);
  assert.equal(buildReelVideoFileName("Mein Buch", "Max & Moritz"), "Reel Mein Buch von Max & Moritz.mp4");
  assert.equal(buildReelTxtFileName("Mein Buch", "Max & Moritz"), "Reel Mein Buch von Max & Moritz.txt");
});

test("all 3 Reel slides draw bucharena.org at the exact same position without overlapping text", async () => {
  await renderReelSlidePngBuffer(SAMPLE_REEL, 1); // register fonts
  const icon = createCanvas(40, 33);
  const decor = createCanvas(300, 260);
  const cover = createCanvas(400, 620);
  const portrait = createCanvas(400, 400);

  const scenarios = [
    ["sample", SAMPLE_REEL],
    ["dense", DENSE_REEL],
    ["sparse", SPARSE_REEL],
  ] as const;

  const footerPositions: { slide: number; scenario: string; x: number; y: number }[] = [];

  for (const [scenarioName, data] of scenarios) {
    for (const slide of [1, 2, 3] as const) {
      const ctx = createCanvas(REEL_WIDTH, REEL_HEIGHT).getContext("2d");
      const drawn: {
        left: number;
        right: number;
        top: number;
        bottom: number;
        text: string;
        rotated: boolean;
      }[] = [];
      let rotatedDepth = 0;
      let footerDraw: { x: number; y: number } | undefined;

      const proxy = new Proxy(ctx, {
        get(_, key) {
          if (key === "rotate") {
            return (angle: number) => {
              if (Math.abs(angle) > 0.1) rotatedDepth++;
              return ctx.rotate(angle);
            };
          }
          if (key === "restore") {
            return () => {
              rotatedDepth = 0;
              return ctx.restore();
            };
          }
          if (key === "fillText") {
            return (text: string, x: number, y: number, maxWidth?: number) => {
              if (text === REEL_FOOTER_TEXT && rotatedDepth === 0) {
                footerDraw = { x, y };
              }
              const fontSize = Number(ctx.font.match(/(\d+)px/)?.[1] ?? 0);
              if (rotatedDepth === 0) {
                assert.ok(fontSize >= 32, `${scenarioName} s${slide} font too small (${fontSize}): ${text}`);
              } else {
                assert.ok(fontSize >= 20, `${scenarioName} s${slide} credit font too small (${fontSize}): ${text}`);
              }
              if (rotatedDepth === 0) {
                const m = ctx.measureText(text);
                const w = Math.min(m.width, maxWidth ?? m.width);
                const left = ctx.textAlign === "center" ? x - w / 2 : x;
                const top = ctx.textBaseline === "middle" ? y - fontSize / 2 : y;
                const bottom = top + Math.max(fontSize * 0.9, (m.actualBoundingBoxAscent || 0) + (m.actualBoundingBoxDescent || 0));
                drawn.push({ left, right: left + w, top, bottom, text, rotated: false });
              }
            };
          }
          const val = Reflect.get(ctx, key);
          return typeof val === "function" ? val.bind(ctx) : val;
        },
        set(_, key, value) {
          return Reflect.set(ctx, key, value);
        },
      }) as unknown as ReelCanvasContextLike;

      drawReelSlide(
        proxy,
        data,
        slide,
        {
          bulletBook: icon,
          decorOpenBook: decor,
          decorBookStack: decor,
          decorBookLaptop: decor,
          coverImg: cover,
          autorImg: portrait,
        },
        { mode: "export" },
      );

      assert.ok(footerDraw, `${scenarioName} slide ${slide} must draw bucharena.org footer`);
      assert.equal(footerDraw.x, REEL_FOOTER_X, `${scenarioName} slide ${slide} footer X`);
      assert.equal(footerDraw.y, REEL_FOOTER_Y, `${scenarioName} slide ${slide} footer Y`);
      footerPositions.push({ slide, scenario: scenarioName, ...footerDraw });

      // Non-footer text must stay above the footer safe zone
      for (const item of drawn) {
        if (item.text === REEL_FOOTER_TEXT) continue;
        assert.ok(
          item.bottom <= REEL_CONTENT_MAX_Y + 4,
          `${scenarioName} s${slide} text below safe zone (${item.bottom} > ${REEL_CONTENT_MAX_Y}): ${item.text}`,
        );
      }

      // Check pairwise overlaps among horizontal text boxes
      for (let i = 0; i < drawn.length; i++) {
        for (let j = i + 1; j < drawn.length; j++) {
          const a = drawn[i];
          const b = drawn[j];
          const overlapX = a.left + 2 < b.right && b.left + 2 < a.right;
          const overlapY = a.top + 2 < b.bottom && b.top + 2 < a.bottom;
          assert.ok(
            !(overlapX && overlapY),
            `${scenarioName} s${slide} overlap between "${a.text}" and "${b.text}"`,
          );
        }
      }
    }
  }

  // Every single footer across all scenarios & slides matches exact same coordinate
  assert.ok(
    footerPositions.every((f) => f.x === REEL_FOOTER_X && f.y === REEL_FOOTER_Y),
    "Footer position must be identical on every slide",
  );
});

test("author portrait preserves non-square aspect ratio without cropping to a square", () => {
  const tallSource = createCanvas(300, 600);
  const processed = createFeatheredGrayscaleCanvas(
    tallSource,
    680,
    (w, h) => createCanvas(w, h),
    28,
  );
  assert.equal(processed.height, 680);
  assert.equal(processed.width, 340);

  const canvas = createCanvas(REEL_WIDTH, REEL_HEIGHT);
  const ctx = canvas.getContext("2d");
  let drawnRect: { w: number; h: number } | undefined;
  const proxy = new Proxy(ctx, {
    get(_, key) {
      if (key === "drawImage") {
        return (img: unknown, _x: number, _y: number, w: number, h: number) => {
          if (img === processed) drawnRect = { w, h };
        };
      }
      const val = Reflect.get(ctx, key);
      return typeof val === "function" ? val.bind(ctx) : val;
    },
    set(_, key, value) {
      return Reflect.set(ctx, key, value);
    },
  }) as unknown as ReelCanvasContextLike;

  drawReelSlide(proxy, SAMPLE_REEL, 3, { autorImg: processed }, { mode: "export" });
  assert.ok(drawnRect, "Author portrait should be drawn on Slide 3");
  assert.ok(drawnRect.w < drawnRect.h, `Expected narrow portrait, got ${drawnRect.w}x${drawnRect.h}`);
  assert.ok(
    Math.abs(drawnRect.w / drawnRect.h - 0.5) < 0.01,
    `Expected 1:2 aspect ratio, got ${drawnRect.w / drawnRect.h}`,
  );
});

test("renderReelSlidePngBuffer and renderReelMp4 produce valid 1080x1920 assets", async () => {
  for (const slide of [1, 2, 3] as const) {
    const png = await renderReelSlidePngBuffer(SAMPLE_REEL, slide);
    assert.ok(png.byteLength > 10_000, `Slide ${slide} PNG should be > 10KB`);
    assert.equal(png[0], 0x89);
    assert.equal(png[1], 0x50);
    assert.equal(png[2], 0x4e);
    assert.equal(png[3], 0x47);
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "reel-mp4-test-"));
  try {
    const { buffer, durationSec } = await renderReelMp4(SAMPLE_REEL);
    assert.ok(buffer.byteLength > 20_000);
    assert.ok(
      Math.abs(durationSec - REEL_TOTAL_DURATION_SEC) < 0.15,
      `Unexpected Reel duration: ${durationSec}`,
    );

    const mp4Path = path.join(tmpDir, "reel.mp4");
    await fs.writeFile(mp4Path, buffer);
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,width,height,r_frame_rate",
      "-of",
      "json",
      mp4Path,
    ]);
    const parsed = JSON.parse(stdout) as {
      streams: {
        codec_type: string;
        codec_name: string;
        width?: number;
        height?: number;
        r_frame_rate?: string;
      }[];
    };
    const video = parsed.streams.find((s) => s.codec_type === "video");
    const audio = parsed.streams.find((s) => s.codec_type === "audio");
    assert.ok(video);
    assert.ok(audio);
    assert.equal(video.codec_name, "h264");
    assert.equal(video.width, 1080);
    assert.equal(video.height, 1920);
    assert.equal(video.r_frame_rate, "30/1");
    assert.equal(audio.codec_name, "aac");

    const check = await normalizeVideoForInstagram(buffer, "reel.mp4");
    assert.equal(check.action, "keep", `Expected keep, got ${check.action}: ${check.reasons.join(", ")}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
