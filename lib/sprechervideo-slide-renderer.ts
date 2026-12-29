import type {
  SprechervideoAspect,
  SprechervideoSlideData,
  SprechervideoSlideNumber,
} from "@/lib/sprechervideo-types";

export interface SprecherCanvasImageLike {
  width: number;
  height: number;
}

export interface SprecherCanvasContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  globalAlpha: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  save(): void;
  restore(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
  ): void;
  setLineDash?(segments: number[]): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(
    text: string,
  ): Pick<
    TextMetrics,
    "width" | "actualBoundingBoxAscent" | "actualBoundingBoxDescent"
  >;
  drawImage(
    image: SprecherCanvasImageLike,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  drawImage(
    image: SprecherCanvasImageLike,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface SprecherSlideImageAssets {
  studioDesk?: SprecherCanvasImageLike | null;
  micWave?: SprecherCanvasImageLike | null;
  openBooks?: SprecherCanvasImageLike | null;
  laptopBook?: SprecherCanvasImageLike | null;
  headphonesBooks?: SprecherCanvasImageLike | null;
  portraitImg?: SprecherCanvasImageLike | null;
}

export interface DrawSprecherSlideOptions {
  /** "preview" shows subtle placeholders for empty text fields; "export" stays clean for MP4. */
  mode?: "preview" | "export";
}

/** Exact centered 4:5 Instagram feed preview region inside a 1080×1920 9:16 canvas. */
export const INSTA_4_5_SAFE_ZONE = {
  x: 0,
  y: 285,
  width: 1080,
  height: 1350,
} as const;

export const SPRECHER_HEADER_FONT =
  '"BuchvideoCinzel", "Cinzel", Georgia, serif';
export const SPRECHER_SERIF_FONT =
  '"Book Antiqua", "Palatino Linotype", Georgia, "Liberation Serif", serif';
export const SPRECHER_BODY_FONT =
  '"Century Gothic", "BuchvideoJost", sans-serif';

const WHITE = "#FFFFFF";
const INK = "#111827";
const HEADER_INK = "#3F3F3F";
const FOOTER_INK = "#6B7280";
const BORDER_COLOR = "#A3A3A3";
const TEAL = "#0D9488";
const CHARCOAL = "#1F2937";

export function getSprecherSlideDimensions(aspect: SprechervideoAspect): {
  width: number;
  height: number;
} {
  return aspect === "16:9"
    ? { width: 1920, height: 1080 }
    : { width: 1080, height: 1920 };
}

function containBounds(
  img: SprecherCanvasImageLike,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img.width || !img.height || w <= 0 || h <= 0) return null;
  const scale = Math.min(w / img.width, h / img.height);
  const width = img.width * scale;
  const height = img.height * scale;
  return {
    x: x + (w - width) / 2,
    y: y + (h - height) / 2,
    width,
    height,
  };
}

function drawRoundedRect(
  ctx: SprecherCanvasContextLike,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

interface Feathered2DContextLike {
  drawImage(
    img: never,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  getImageData(
    x: number,
    y: number,
    w: number,
    h: number,
  ): { data: Uint8ClampedArray };
  putImageData(imageData: never, dx: number, dy: number): void;
}

/**
 * Preserves aspect ratio and full color while feathering edges smoothly to transparent
 * so speaker portraits blend cleanly into the white slide background.
 */
export function createFeatheredColorCanvas<
  TCanvas extends SprecherCanvasImageLike & {
    getContext(type: "2d"): Feathered2DContextLike | null;
  },
>(
  source: SprecherCanvasImageLike,
  maxW: number,
  maxH: number,
  makeCanvas: (w: number, h: number) => TCanvas,
  featherPx = 32,
): TCanvas {
  if (!source.width || !source.height) {
    return makeCanvas(Math.max(1, maxW), Math.max(1, maxH));
  }

  const scale = Math.min(1, maxW / source.width, maxH / source.height);
  const outW = Math.max(1, Math.round(source.width * scale));
  const outH = Math.max(1, Math.round(source.height * scale));
  const out = makeCanvas(outW, outH);
  const ctx = out.getContext("2d");
  if (!ctx) return out;

  ctx.drawImage(
    source as never,
    0,
    0,
    source.width,
    source.height,
    0,
    0,
    outW,
    outH,
  );

  const imgData = ctx.getImageData(0, 0, outW, outH);
  const px = imgData.data;
  const featherX = Math.max(1, Math.min(featherPx, Math.floor(outW * 0.14)));
  const featherY = Math.max(1, Math.min(featherPx, Math.floor(outH * 0.14)));

  for (let y = 0; y < outH; y++) {
    const dy = Math.min(y, outH - 1 - y);
    const fy = dy >= featherY ? 1 : dy / featherY;
    for (let x = 0; x < outW; x++) {
      const dx = Math.min(x, outW - 1 - x);
      const fx = dx >= featherX ? 1 : dx / featherX;
      const edge = fx * fy;
      const smooth = edge * edge * (3 - 2 * edge);
      const i = (y * outW + x) * 4;
      px[i + 3] = Math.round(px[i + 3] * smooth);
    }
  }
  ctx.putImageData(imgData as never, 0, 0);
  return out;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function wrapText(
  ctx: SprecherCanvasContextLike,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  const safeWidth = Math.max(12, width);
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
  for (const para of paragraphs) {
    const words = para.match(/\S+/g);
    if (!words || words.length === 0) continue;
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= safeWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (ctx.measureText(word).width <= safeWidth) {
        line = word;
        continue;
      }
      line = "";
      for (const { segment } of graphemes.segment(word)) {
        if (line && ctx.measureText(line + segment).width > safeWidth) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

interface TextFitOptions {
  width: number | number[];
  height: number;
  size: number;
  minSize: number;
  weight?: "400" | "600" | "700";
  family?: string;
  lineHeightFactor?: number;
  itemGap?: number;
}

interface TextLayout {
  font: string;
  size: number;
  lines: string[];
  lineHeight: number;
  height: number;
  shortened: boolean;
}

function fitTextGroup(
  ctx: SprecherCanvasContextLike,
  texts: string[],
  {
    width,
    height,
    size,
    minSize,
    weight = "400",
    family = SPRECHER_BODY_FONT,
    lineHeightFactor = 1.28,
    itemGap = 0,
  }: TextFitOptions,
): TextLayout[] {
  const widths = typeof width === "number" ? texts.map(() => width) : width;
  const nonEmptyCount = texts.filter((t) => t.trim().length > 0).length;
  const totalGap = Math.max(0, nonEmptyCount - 1) * itemGap;
  const usableHeight = Math.max(24, height - totalGap);

  ctx.save();
  let font = "";
  let lineHeight = 0;
  let lineBudget = 0;
  let wrapped: string[][] = [];
  let currentSize = size;

  for (;;) {
    font = `${weight} ${currentSize}px ${family}`;
    ctx.font = font;
    lineHeight = Math.ceil(currentSize * lineHeightFactor);
    lineBudget = Math.max(nonEmptyCount > 0 ? 1 : 0, Math.floor(usableHeight / lineHeight));
    wrapped = texts.map((text, index) =>
      text.trim() ? wrapText(ctx, text, Math.max(12, widths[index] - 8)) : [],
    );
    const totalLines = wrapped.reduce((sum, lines) => sum + lines.length, 0);
    if (totalLines <= lineBudget || currentSize <= minSize) break;
    currentSize = Math.max(currentSize - 2, minSize);
  }

  const kept = wrapped.map((lines) => Math.min(1, lines.length));
  let spare = lineBudget - kept.reduce((sum, count) => sum + count, 0);
  while (spare > 0) {
    const prevSpare = spare;
    for (let i = 0; i < kept.length && spare > 0; i++) {
      if (kept[i] < wrapped[i].length) {
        kept[i]++;
        spare--;
      }
    }
    if (spare === prevSpare) break;
  }

  const result = wrapped.map((lines, index) => {
    const targetCount = Math.max(kept[index], 0);
    const visible = lines.slice(0, targetCount);
    const shortened = visible.length < lines.length;
    if (shortened && visible.length > 0) {
      const lastIdx = visible.length - 1;
      const segs = Array.from(
        graphemes.segment(visible[lastIdx]),
        ({ segment }) => segment,
      );
      while (
        segs.length > 0 &&
        ctx.measureText(segs.join("").trimEnd() + "…").width > widths[index] - 8
      ) {
        segs.pop();
      }
      visible[lastIdx] = segs.join("").trimEnd() + "…";
    }
    return {
      font,
      size: currentSize,
      lines: visible,
      lineHeight,
      height: visible.length * lineHeight,
      shortened,
    };
  });
  ctx.restore();
  return result;
}

function drawTextLayout(
  ctx: SprecherCanvasContextLike,
  text: TextLayout,
  x: number,
  y: number,
  width: number,
  color = INK,
  centered = false,
) {
  if (!text.lines.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y - 4, width, text.height + 10);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.textAlign = centered ? "center" : "left";
  ctx.textBaseline = "top";
  ctx.font = text.font;
  const textX = centered ? x + width / 2 : x + 2;
  text.lines.forEach((line, index) => {
    ctx.fillText(line, textX, y + index * text.lineHeight, width - 4);
  });
  ctx.restore();
}

function centerBlockVertically(
  ctx: SprecherCanvasContextLike,
  y: number,
  height: number,
  blocks: [text: TextLayout, offset: number][],
): number {
  let inkTop = Infinity;
  let inkBottom = -Infinity;
  ctx.save();
  ctx.textBaseline = "top";
  for (const [text, offset] of blocks) {
    if (!text.lines.length) continue;
    ctx.font = text.font;
    for (const [index, line] of text.lines.entries()) {
      const m = ctx.measureText(line);
      const baselineY = offset + index * text.lineHeight;
      inkTop = Math.min(inkTop, Math.max(offset, baselineY));
      inkBottom = Math.max(
        inkBottom,
        Math.min(
          offset + text.height,
          baselineY +
            (m.actualBoundingBoxDescent || 0) +
            (m.actualBoundingBoxAscent || text.size * 0.72),
        ),
      );
    }
  }
  ctx.restore();
  if (!Number.isFinite(inkTop) || !Number.isFinite(inkBottom)) return y;
  return y + (height - inkTop - inkBottom) / 2;
}

/** Draws the outer editorial border, header label ("SPRECHERVORSTELLUNG"), and subtle footer. */
function drawEditorialFrame(
  ctx: SprecherCanvasContextLike,
  aspect: SprechervideoAspect,
) {
  const { width: w, height: h } = getSprecherSlideDimensions(aspect);
  const isWide = aspect === "16:9";

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, w, h);

  if (isWide) {
    const left = 44;
    const top = 44;
    const right = w - 44;
    const bottom = h - 44;
    const headerText = "SPRECHERVORSTELLUNG";
    ctx.save();
    ctx.font = `400 38px ${SPRECHER_HEADER_FONT}`;
    const headerW = ctx.measureText(headerText).width;
    const headerCenterX = 1425;
    const headerGapLeft = headerCenterX - headerW / 2 - 28;
    const headerGapRight = headerCenterX + headerW / 2 + 28;

    const footerText = "bucharena.org";
    ctx.font = `400 22px ${SPRECHER_BODY_FONT}`;
    const footerW = ctx.measureText(footerText).width;
    const footerGapLeft = w / 2 - footerW / 2 - 20;
    const footerGapRight = w / 2 + footerW / 2 + 20;

    ctx.strokeStyle = BORDER_COLOR;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(headerGapLeft, top);
    ctx.moveTo(headerGapRight, top);
    ctx.lineTo(right, top);
    ctx.lineTo(right, bottom);
    ctx.lineTo(footerGapRight, bottom);
    ctx.moveTo(footerGapLeft, bottom);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left, top);
    ctx.stroke();

    ctx.fillStyle = HEADER_INK;
    ctx.font = `400 38px ${SPRECHER_HEADER_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(headerText, headerCenterX, top + 1);

    ctx.fillStyle = FOOTER_INK;
    ctx.font = `400 22px ${SPRECHER_BODY_FONT}`;
    ctx.fillText(footerText, w / 2, bottom);
    ctx.restore();
    return;
  }

  // 9:16 editorial frame spanning the full canvas, with header placed inside the 4:5 safe zone top
  const left = 42;
  const top = 52;
  const right = w - 42;
  const bottom = h - 52;

  ctx.save();
  const footerText = "bucharena.org";
  ctx.font = `400 28px ${SPRECHER_BODY_FONT}`;
  const footerW = ctx.measureText(footerText).width;
  const footerGapLeft = w / 2 - footerW / 2 - 22;
  const footerGapRight = w / 2 + footerW / 2 + 22;

  ctx.strokeStyle = BORDER_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(footerGapRight, bottom);
  ctx.moveTo(footerGapLeft, bottom);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left, top);
  ctx.stroke();

  // Header inside Instagram 4:5 safe zone (y = 302..352)
  const headerY = 327;
  const headerText = "SPRECHERVORSTELLUNG";
  ctx.font = `400 38px ${SPRECHER_HEADER_FONT}`;
  const headerW = ctx.measureText(headerText).width;
  const gapHalf = headerW / 2 + 24;

  ctx.strokeStyle = BORDER_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, headerY);
  ctx.lineTo(Math.max(76, w / 2 - gapHalf), headerY);
  ctx.moveTo(Math.min(w - 76, w / 2 + gapHalf), headerY);
  ctx.lineTo(w - 76, headerY);
  ctx.stroke();

  ctx.fillStyle = HEADER_INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(headerText, w / 2, headerY + 1, 880);

  ctx.fillStyle = FOOTER_INK;
  ctx.font = `400 28px ${SPRECHER_BODY_FONT}`;
  ctx.fillText(footerText, w / 2, bottom);
  ctx.restore();
}

/** Clean generic vector microphone + teal soundwave icon used as bullet marker. */
function drawMicBulletIcon(
  ctx: SprecherCanvasContextLike,
  x: number,
  y: number,
  size: number,
) {
  const s = size / 40;
  ctx.save();
  ctx.strokeStyle = CHARCOAL;
  ctx.fillStyle = CHARCOAL;
  ctx.lineWidth = 2.6 * s;
  if (ctx.lineCap !== undefined) ctx.lineCap = "round";
  if (ctx.lineJoin !== undefined) ctx.lineJoin = "round";

  drawRoundedRect(ctx, x + 7 * s, y + 4 * s, 12 * s, 20 * s, 6 * s);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + 13 * s, y + 18 * s, 9.5 * s, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + 13 * s, y + 27.5 * s);
  ctx.lineTo(x + 13 * s, y + 34 * s);
  ctx.moveTo(x + 8 * s, y + 34 * s);
  ctx.lineTo(x + 18 * s, y + 34 * s);
  ctx.stroke();

  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.arc(x + 21 * s, y + 14 * s, 5.5 * s, -0.35 * Math.PI, 0.35 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 21 * s, y + 14 * s, 10.5 * s, -0.38 * Math.PI, 0.38 * Math.PI);
  ctx.stroke();

  ctx.restore();
}

function drawContainedImage(
  ctx: SprecherCanvasContextLike,
  img: SprecherCanvasImageLike | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img?.width || !img.height) return null;
  const bounds = containBounds(img, x, y, w, h);
  if (!bounds) return null;
  ctx.drawImage(img, bounds.x, bounds.y, bounds.width, bounds.height);
  return bounds;
}

function drawSlide1(
  ctx: SprecherCanvasContextLike,
  data: SprechervideoSlideData,
  aspect: SprechervideoAspect,
  assets: SprecherSlideImageAssets,
  mode: "preview" | "export",
): boolean {
  const isWide = aspect === "16:9";
  drawEditorialFrame(ctx, aspect);

  const quoteRaw =
    data.zitat?.trim() ||
    (mode === "preview"
      ? "Wenn meine Stimme ein Gefühl wäre, dann wäre sie …"
      : "");
  const nameRaw =
    data.sprecherName?.trim() || (mode === "preview" ? "Dein Name" : "");
  const subRaw =
    data.untertitel?.trim() ||
    (mode === "preview" ? "Sprecher:in für Hörbuch & Voiceover" : "");
  const hasPortrait = Boolean(
    assets.portraitImg?.width && assets.portraitImg.height,
  );

  if (isWide) {
    let shortened = false;
    if (quoteRaw) {
      const [quote] = fitTextGroup(ctx, [quoteRaw], {
        width: 1660,
        height: 295,
        size: 52,
        minSize: 28,
        weight: "700",
        family: SPRECHER_SERIF_FONT,
        lineHeightFactor: 1.24,
      });
      const qy = centerBlockVertically(ctx, 130, 295, [[quote, 0]]);
      drawTextLayout(
        ctx,
        quote,
        130,
        qy,
        1660,
        data.zitat?.trim() ? INK : "#9CA3AF",
        true,
      );
      shortened ||= quote.shortened;
    }

    // Bottom-left watercolor illustration
    drawContainedImage(ctx, assets.studioDesk, 76, 525, 490, 430);

    // Center name + subtitle block
    const textX = 590;
    const textW = 635;
    const textTop = 480;
    const textH = 460;

    const [name] = nameRaw
      ? fitTextGroup(ctx, [nameRaw], {
          width: textW,
          height: 220,
          size: 62,
          minSize: 34,
          weight: "700",
          family: SPRECHER_SERIF_FONT,
          lineHeightFactor: 1.16,
        })
      : [
          {
            font: `700 62px ${SPRECHER_SERIF_FONT}`,
            size: 62,
            lines: [],
            lineHeight: 0,
            height: 0,
            shortened: false,
          },
        ];

    const [sub] = subRaw
      ? fitTextGroup(ctx, [subRaw], {
          width: textW,
          height: 170,
          size: 34,
          minSize: 22,
          weight: "400",
          family: SPRECHER_BODY_FONT,
          lineHeightFactor: 1.3,
        })
      : [
          {
            font: `400 34px ${SPRECHER_BODY_FONT}`,
            size: 34,
            lines: [],
            lineHeight: 0,
            height: 0,
            shortened: false,
          },
        ];

    const gap = name.height > 0 && sub.height > 0 ? 28 : 0;
    const blockTop = centerBlockVertically(ctx, textTop, textH, [
      [name, 0],
      [sub, name.height + gap],
    ]);
    drawTextLayout(
      ctx,
      name,
      textX,
      blockTop,
      textW,
      data.sprecherName?.trim() ? INK : "#9CA3AF",
      true,
    );
    drawTextLayout(
      ctx,
      sub,
      textX,
      blockTop + name.height + gap,
      textW,
      data.untertitel?.trim() ? "#1F2937" : "#9CA3AF",
      true,
    );
    shortened ||= name.shortened || sub.shortened;

    // Right slot: feathered portrait OR balanced headphones+books watercolor fallback
    if (hasPortrait) {
      drawContainedImage(ctx, assets.portraitImg, 1255, 460, 575, 515);
    } else {
      drawContainedImage(ctx, assets.headphonesBooks, 1265, 475, 550, 490);
    }

    return shortened;
  }

  // 9:16 Slide 1: ALL core content inside Instagram 4:5 safe zone (y = 285..1635)
  let shortened = false;
  if (quoteRaw) {
    const [quote] = fitTextGroup(ctx, [quoteRaw], {
      width: 908,
      height: 225,
      size: 40,
      minSize: 24,
      weight: "700",
      family: SPRECHER_SERIF_FONT,
      lineHeightFactor: 1.24,
    });
    const qy = centerBlockVertically(ctx, 374, 225, [[quote, 0]]);
    drawTextLayout(
      ctx,
      quote,
      86,
      qy,
      908,
      data.zitat?.trim() ? INK : "#9CA3AF",
      true,
    );
    shortened ||= quote.shortened;
  }

  if (nameRaw) {
    const [name] = fitTextGroup(ctx, [nameRaw], {
      width: 908,
      height: 112,
      size: 64,
      minSize: 36,
      weight: "700",
      family: SPRECHER_SERIF_FONT,
      lineHeightFactor: 1.15,
    });
    const ny = centerBlockVertically(ctx, 615, 112, [[name, 0]]);
    drawTextLayout(
      ctx,
      name,
      86,
      ny,
      908,
      data.sprecherName?.trim() ? INK : "#9CA3AF",
      true,
    );
    shortened ||= name.shortened;
  }

  // Center hero slot: feathered portrait OR studio-desk watercolor illustration
  if (hasPortrait) {
    drawContainedImage(ctx, assets.portraitImg, 180, 738, 720, 585);
  } else {
    drawContainedImage(ctx, assets.studioDesk, 180, 742, 720, 575);
  }

  if (subRaw) {
    const [sub] = fitTextGroup(ctx, [subRaw], {
      width: 908,
      height: 185,
      size: 44,
      minSize: 26,
      weight: "700",
      family: SPRECHER_BODY_FONT,
      lineHeightFactor: 1.24,
    });
    const sy = centerBlockVertically(ctx, 1345, 185, [[sub, 0]]);
    drawTextLayout(
      ctx,
      sub,
      86,
      sy,
      908,
      data.untertitel?.trim() ? INK : "#9CA3AF",
      true,
    );
    shortened ||= sub.shortened;
  }

  // Corner watercolor accents strictly below the 4:5 crop (y = 1650..1835), no duplicates!
  if (hasPortrait) {
    drawContainedImage(ctx, assets.studioDesk, 62, 1650, 250, 185);
  } else {
    drawContainedImage(ctx, assets.openBooks, 72, 1650, 230, 185);
  }
  drawContainedImage(ctx, assets.headphonesBooks, 768, 1650, 250, 185);

  return shortened;
}

function drawBulletSlide(
  ctx: SprecherCanvasContextLike,
  aspect: SprechervideoAspect,
  headingText: string,
  rawPoints: readonly string[],
  art: SprecherCanvasImageLike | null | undefined,
  cfg: {
    landscapeTextW: number;
    landscapeArtBox: { x: number; y: number; w: number; h: number };
    landscapeFontMax: number;
    landscapeTextTop: number;
    landscapeTextH: number;
    portraitBulletsMaxBottom: number;
    portraitFontMax: number;
    portraitArtMaxW: number;
  },
  mode: "preview" | "export",
): boolean {
  const isWide = aspect === "16:9";
  drawEditorialFrame(ctx, aspect);

  const visiblePoints = rawPoints.map((p) => p.trim()).filter(Boolean);
  const points =
    visiblePoints.length > 0
      ? visiblePoints
      : mode === "preview"
        ? [
            "Punkt 1 hinzufügen …",
            "Punkt 2 hinzufügen …",
            "Punkt 3 hinzufügen …",
          ]
        : [];
  const isPlaceholder = visiblePoints.length === 0;
  let shortened = false;

  if (isWide) {
    const [heading] = fitTextGroup(ctx, [headingText.trim() || ""], {
      width: Math.max(cfg.landscapeTextW, 980),
      height: 112,
      size: 56,
      minSize: 34,
      weight: "700",
      family: SPRECHER_BODY_FONT,
      lineHeightFactor: 1.15,
    });
    drawTextLayout(
      ctx,
      heading,
      110,
      118,
      Math.max(cfg.landscapeTextW, 980),
      INK,
      false,
    );
    shortened ||= heading.shortened;

    drawContainedImage(
      ctx,
      art,
      cfg.landscapeArtBox.x,
      cfg.landscapeArtBox.y,
      cfg.landscapeArtBox.w,
      cfg.landscapeArtBox.h,
    );

    if (points.length > 0) {
      const iconSize = 40;
      const iconGap = 18;
      const itemGap = points.length >= 5 ? 24 : 36;
      const textX = 110 + iconSize + iconGap;
      const textW = cfg.landscapeTextW - iconSize - iconGap;
      const layouts = fitTextGroup(ctx, points, {
        width: textW,
        height: cfg.landscapeTextH,
        size: cfg.landscapeFontMax,
        minSize: 24,
        weight: "700",
        family: SPRECHER_BODY_FONT,
        lineHeightFactor: 1.24,
        itemGap,
      });

      const usedH =
        layouts.reduce((sum, l) => sum + l.height, 0) +
        Math.max(0, layouts.length - 1) * itemGap;
      const spare = Math.max(0, cfg.landscapeTextH - usedH);
      let y = cfg.landscapeTextTop + Math.min(spare * 0.25, 55);

      for (const layout of layouts) {
        const iconY =
          y + Math.max(0, Math.round((layout.lineHeight - iconSize) / 2));
        drawMicBulletIcon(ctx, 110, iconY, iconSize);
        drawTextLayout(
          ctx,
          layout,
          textX,
          y,
          textW,
          isPlaceholder ? "#9CA3AF" : INK,
          false,
        );
        y += layout.height + itemGap;
        shortened ||= layout.shortened;
      }
    }

    return shortened;
  }

  // 9:16 bullet slide — heading + all bullets strictly inside 4:5 (y = 285..1635)
  const [heading] = fitTextGroup(ctx, [headingText.trim() || ""], {
    width: 908,
    height: 136,
    size: 56,
    minSize: 34,
    weight: "700",
    family: SPRECHER_BODY_FONT,
    lineHeightFactor: 1.15,
  });
  const hy = centerBlockVertically(ctx, 376, 136, [[heading, 0]]);
  drawTextLayout(ctx, heading, 86, hy, 908, INK, true);
  shortened ||= heading.shortened;

  const bulletsTop = 532;
  const maxBulletsH = cfg.portraitBulletsMaxBottom - bulletsTop;
  let actualBulletsBottom = bulletsTop;

  if (points.length > 0) {
    const iconSize = 40;
    const iconGap = 16;
    const itemGap = points.length >= 5 ? 20 : 28;
    const startX = 92;
    const textX = startX + iconSize + iconGap;
    const textW = 896 - iconSize - iconGap;

    const layouts = fitTextGroup(ctx, points, {
      width: textW,
      height: maxBulletsH,
      size: cfg.portraitFontMax,
      minSize: 24,
      weight: "700",
      family: SPRECHER_BODY_FONT,
      lineHeightFactor: 1.24,
      itemGap,
    });

    const usedH =
      layouts.reduce((sum, l) => sum + l.height, 0) +
      Math.max(0, layouts.length - 1) * itemGap;
    const spare = Math.max(0, maxBulletsH - usedH);
    let y = bulletsTop + Math.min(spare * 0.2, 34);

    for (const layout of layouts) {
      const iconY =
        y + Math.max(0, Math.round((layout.lineHeight - iconSize) / 2));
      drawMicBulletIcon(ctx, startX, iconY, iconSize);
      drawTextLayout(
        ctx,
        layout,
        textX,
        y,
        textW,
        isPlaceholder ? "#9CA3AF" : INK,
        false,
      );
      y += layout.height + itemGap;
      shortened ||= layout.shortened;
    }
    actualBulletsBottom = y - itemGap;
  }

  const artTop = Math.max(actualBulletsBottom + 32, bulletsTop + 40);
  const artMaxBottom = 1790;
  const artH = Math.max(0, artMaxBottom - artTop);
  if (art && artH >= 120) {
    drawContainedImage(
      ctx,
      art,
      (1080 - cfg.portraitArtMaxW) / 2,
      artTop,
      cfg.portraitArtMaxW,
      artH,
    );
  }

  return shortened;
}

/** Draws a Sprechervideo slide (1–5) and reports whether any text had to be truncated or overflowed. */
export function drawSprechervideoSlide(
  ctx: SprecherCanvasContextLike,
  data: SprechervideoSlideData,
  slideNumber: SprechervideoSlideNumber,
  aspect: SprechervideoAspect,
  assets: SprecherSlideImageAssets,
  options?: DrawSprecherSlideOptions,
): boolean {
  const mode = options?.mode ?? "export";
  switch (slideNumber) {
    case 1:
      return drawSlide1(ctx, data, aspect, assets, mode);
    case 2:
      return drawBulletSlide(
        ctx,
        aspect,
        data.stimmeHeading || "Wie meine Stimme wirkt:",
        data.stimmePunkte ?? [],
        assets.micWave,
        {
          landscapeTextW: 850,
          landscapeArtBox: { x: 1005, y: 195, w: 815, h: 765 },
          landscapeFontMax: 44,
          landscapeTextTop: 265,
          landscapeTextH: 690,
          portraitBulletsMaxBottom: 1145,
          portraitFontMax: 44,
          portraitArtMaxW: 780,
        },
        mode,
      );
    case 3:
      return drawBulletSlide(
        ctx,
        aspect,
        data.geschichtenHeading || "Warum ich Geschichten liebe:",
        data.geschichtenPunkte ?? [],
        assets.openBooks,
        {
          landscapeTextW: 1210,
          landscapeArtBox: { x: 1365, y: 200, w: 455, h: 760 },
          landscapeFontMax: 42,
          landscapeTextTop: 265,
          landscapeTextH: 690,
          portraitBulletsMaxBottom: 1195,
          portraitFontMax: 42,
          portraitArtMaxW: 480,
        },
        mode,
      );
    case 4:
      return drawBulletSlide(
        ctx,
        aspect,
        data.projekteHeading || "Aktuelle Projekte und Formate",
        data.projektePunkte ?? [],
        assets.laptopBook,
        {
          landscapeTextW: 1190,
          landscapeArtBox: { x: 1345, y: 300, w: 480, h: 620 },
          landscapeFontMax: 42,
          landscapeTextTop: 265,
          landscapeTextH: 690,
          portraitBulletsMaxBottom: 1235,
          portraitFontMax: 40,
          portraitArtMaxW: 540,
        },
        mode,
      );
    case 5:
      return drawBulletSlide(
        ctx,
        aspect,
        data.zusammenfassungHeading || "Zusammenfassung",
        data.zusammenfassungPunkte ?? [],
        assets.headphonesBooks,
        {
          landscapeTextW: 1090,
          landscapeArtBox: { x: 1245, y: 215, w: 575, h: 745 },
          landscapeFontMax: 38,
          landscapeTextTop: 248,
          landscapeTextH: 730,
          portraitBulletsMaxBottom: 1310,
          portraitFontMax: 36,
          portraitArtMaxW: 450,
        },
        mode,
      );
  }
}
