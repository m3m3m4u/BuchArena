import {
  getReelAuthorLabel,
  getReelAuthorSlideHeading,
  getReelCoverCreditLine,
  type ReelSlideData,
  type ReelSlideNumber,
} from "@/lib/reel-types";

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

export const REEL_FOOTER_TEXT = "bucharena.org";
export const REEL_FOOTER_X = REEL_WIDTH / 2;
export const REEL_FOOTER_Y = 1838;
export const REEL_CONTENT_MAX_Y = 1810;

export const REEL_BODY_FONT = '"Century Gothic", "BuchvideoJost", sans-serif';
export const REEL_SERIF_FONT =
  '"Book Antiqua", "BuchvideoCinzel", "Palatino Linotype", Georgia, serif';

const INK = "#111827";
const MUTED_INK = "#4B5563";
const HEADER_INK = "#3F3F3F";
const CARD_BORDER = "#B2B2B2";
const WHITE = "#FFFFFF";
const PLACEHOLDER_BG = "#F3F4F6";
const PLACEHOLDER_BORDER = "#D1D5DB";

export interface ReelCanvasImageLike {
  width: number;
  height: number;
}

export interface ReelCanvasContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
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
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  setLineDash?(segments: number[]): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(
    text: string,
  ): Pick<TextMetrics, "width" | "actualBoundingBoxAscent" | "actualBoundingBoxDescent">;
  drawImage(
    image: ReelCanvasImageLike,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  drawImage(
    image: ReelCanvasImageLike,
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

export interface ReelImageAssets {
  bulletBook?: ReelCanvasImageLike | null;
  decorOpenBook?: ReelCanvasImageLike | null;
  decorBookStack?: ReelCanvasImageLike | null;
  decorBookLaptop?: ReelCanvasImageLike | null;
  coverImg?: ReelCanvasImageLike | null;
  autorImg?: ReelCanvasImageLike | null;
}

export interface DrawReelSlideOptions {
  /** "preview" renders subtle placeholders when optional images/texts are empty; "export" stays clean for MP4. */
  mode?: "preview" | "export";
}

interface ReelTextLayout {
  font: string;
  size: number;
  lines: string[];
  lineHeight: number;
  height: number;
  shortened: boolean;
}

interface ReelTextFitOptions {
  width: number | number[];
  height: number;
  size: number;
  minSize: number;
  weight?: "400" | "600" | "700";
  family?: string;
  lineHeightFactor?: number;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function containImageBounds(
  img: ReelCanvasImageLike,
  x: number,
  y: number,
  w: number,
  h: number,
): { x: number; y: number; width: number; height: number } | null {
  if (!img.width || !img.height) return null;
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

function wrapReelText(
  ctx: ReelCanvasContextLike,
  text: string,
  width: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  const safeWidth = Math.max(10, width);

  for (const word of text.match(/\S+/g) ?? []) {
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
  return lines;
}

function fitReelTextGroup(
  ctx: ReelCanvasContextLike,
  texts: string[],
  {
    width,
    height,
    size,
    minSize,
    weight = "400",
    family = REEL_BODY_FONT,
    lineHeightFactor = 1.28,
  }: ReelTextFitOptions,
): ReelTextLayout[] {
  const widths = typeof width === "number" ? texts.map(() => width) : width;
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
    lineBudget = Math.max(0, Math.floor(height / lineHeight));
    wrapped = texts.map((text, index) =>
      text.trim() ? wrapReelText(ctx, text, Math.max(10, widths[index] - 6)) : [],
    );
    const totalLines = wrapped.reduce((sum, lines) => sum + lines.length, 0);
    if (totalLines <= lineBudget || currentSize <= minSize) break;
    currentSize = Math.max(currentSize - 2, minSize);
  }

  // Reserve 1 line per non-empty item before distributing remaining lines.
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
      const segs = Array.from(graphemes.segment(visible[lastIdx]), ({ segment }) => segment);
      while (
        segs.length > 0 &&
        ctx.measureText(segs.join("").trimEnd() + "…").width > widths[index] - 6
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
  ctx: ReelCanvasContextLike,
  text: ReelTextLayout,
  x: number,
  y: number,
  width: number,
  color = INK,
  centered = false,
) {
  if (!text.lines.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, text.height + 4);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.textAlign = centered ? "center" : "left";
  ctx.textBaseline = "top";
  ctx.font = text.font;
  const textX = centered ? x + width / 2 : x + 3;
  text.lines.forEach((line, index) => {
    ctx.fillText(line, textX, y + index * text.lineHeight, width - 6);
  });
  ctx.restore();
}

function centerTextVertically(
  ctx: ReelCanvasContextLike,
  y: number,
  height: number,
  blocks: [text: ReelTextLayout, offset: number][],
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
        Math.min(offset + text.height, baselineY + m.actualBoundingBoxDescent + (m.actualBoundingBoxAscent || text.size * 0.72)),
      );
    }
  }
  ctx.restore();
  if (!Number.isFinite(inkTop) || !Number.isFinite(inkBottom)) return y;
  return y + (height - inkTop - inkBottom) / 2;
}

function distributeRows(
  minTop: number,
  maxBottom: number,
  heights: number[],
  minGap: number,
  maxGap: number,
): { y: number; gap: number } {
  const count = heights.length;
  if (count === 0) return { y: minTop, gap: minGap };
  const totalHeight = heights.reduce((sum, h) => sum + h, 0);
  const gaps = Math.max(0, count - 1);
  const available = Math.max(0, maxBottom - minTop - totalHeight);
  const gap =
    gaps > 0 ? Math.min(maxGap, Math.max(minGap, available / gaps)) : minGap;
  const usedHeight = totalHeight + gap * gaps;
  const spare = Math.max(0, maxBottom - minTop - usedHeight);
  // Gently center sparse content slightly above dead-center so it feels anchored.
  return { y: minTop + spare * 0.35, gap };
}

function drawRoundedRect(
  ctx: ReelCanvasContextLike,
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

/**
 * Constant footer drawn at the exact same position on every Reel slide (1, 2, and 3).
 */
export function drawReelFooter(ctx: ReelCanvasContextLike) {
  ctx.save();
  ctx.fillStyle = "#1F2937";
  ctx.font = `600 36px ${REEL_BODY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(REEL_FOOTER_TEXT, REEL_FOOTER_X, REEL_FOOTER_Y, 640);
  ctx.restore();
}

function drawBulletList(
  ctx: ReelCanvasContextLike,
  items: string[],
  bulletIcon: ReelCanvasImageLike | null | undefined,
  {
    x,
    width,
    minTop,
    maxBottom,
    size = 46,
    minSize = 32,
    minGap = 24,
    maxGap = 46,
    color = INK,
  }: {
    x: number;
    width: number;
    minTop: number;
    maxBottom: number;
    size?: number;
    minSize?: number;
    minGap?: number;
    maxGap?: number;
    color?: string;
  },
): boolean {
  const visible = items.map((s) => s.trim()).filter(Boolean);
  if (visible.length === 0) return false;

  const iconW = 40;
  const iconH = 33;
  const iconGap = 18;
  const textX = x + iconW + iconGap;
  const textWidth = width - iconW - iconGap;

  // Reserve vertical space for gaps between items when computing text size.
  const reservedGaps = minGap * Math.max(0, visible.length - 1);
  const layouts = fitReelTextGroup(ctx, visible, {
    width: textWidth,
    height: Math.max(60, maxBottom - minTop - reservedGaps),
    size,
    minSize,
    weight: "700",
    lineHeightFactor: 1.26,
  });

  const heights = layouts.map((l) => l.height);
  const spacing = distributeRows(minTop, maxBottom, heights, minGap, maxGap);
  let y = spacing.y;

  for (const layout of layouts) {
    const iconY = y + Math.max(0, Math.round((layout.lineHeight - iconH) / 2));
    if (bulletIcon?.width && bulletIcon.height) {
      const iconBounds = containImageBounds(bulletIcon, x, iconY, iconW, iconH);
      if (iconBounds) {
        ctx.drawImage(
          bulletIcon,
          iconBounds.x,
          iconBounds.y,
          iconBounds.width,
          iconBounds.height,
        );
      }
    } else {
      ctx.save();
      ctx.fillStyle = "#1F2937";
      ctx.fillRect(x + 8, iconY + 6, 22, 22);
      ctx.restore();
    }

    drawTextLayout(ctx, layout, textX, y, textWidth, color, false);
    y += layout.height + spacing.gap;
  }

  return layouts.some((l) => l.shortened);
}

/**
 * Applies grayscale luminance conversion and soft feathered edges to an author portrait.
 * Works identically in the browser (`document.createElement("canvas")`) and server (`@napi-rs/canvas`).
 */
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
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
  putImageData(imageData: never, dx: number, dy: number): void;
}

export function createFeatheredGrayscaleCanvas<
  TCanvas extends ReelCanvasImageLike & {
    getContext(type: "2d"): Feathered2DContextLike | null;
  },
>(
  source: ReelCanvasImageLike,
  maxDim: number,
  makeCanvas: (w: number, h: number) => TCanvas,
  featherPx = 28,
): TCanvas {
  if (!source.width || !source.height) {
    return makeCanvas(Math.max(1, maxDim), Math.max(1, maxDim));
  }

  // Preserve original aspect ratio instead of cropping to a square
  const scale = maxDim / Math.max(source.width, source.height);
  const outW = Math.max(1, Math.round(source.width * scale));
  const outH = Math.max(1, Math.round(source.height * scale));
  const out = makeCanvas(outW, outH);
  const ctx = out.getContext("2d");
  if (!ctx) return out;

  ctx.drawImage(source as never, 0, 0, source.width, source.height, 0, 0, outW, outH);

  const imgData = ctx.getImageData(0, 0, outW, outH);
  const px = imgData.data;
  const featherX = Math.max(1, Math.min(featherPx, Math.floor(outW * 0.12)));
  const featherY = Math.max(1, Math.min(featherPx, Math.floor(outH * 0.12)));

  for (let y = 0; y < outH; y++) {
    const dy = Math.min(y, outH - 1 - y);
    const fy = dy >= featherY ? 1 : dy / featherY;
    for (let x = 0; x < outW; x++) {
      const dx = Math.min(x, outW - 1 - x);
      const fx = dx >= featherX ? 1 : dx / featherX;
      // Smoothstep edge feathering
      const edge = fx * fy;
      const smooth = edge * edge * (3 - 2 * edge);
      const i = (y * outW + x) * 4;
      const lum = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
      px[i] = lum;
      px[i + 1] = lum;
      px[i + 2] = lum;
      px[i + 3] = Math.round(px[i + 3] * smooth);
    }
  }
  ctx.putImageData(imgData as never, 0, 0);
  return out;
}

function drawSlide1(
  ctx: ReelCanvasContextLike,
  data: ReelSlideData,
  assets: ReelImageAssets,
  mode: "preview" | "export",
): boolean {
  let shortened = false;

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  // Header: BUCHEMPFEHLUNG
  ctx.save();
  ctx.fillStyle = HEADER_INK;
  ctx.font = `400 66px ${REEL_SERIF_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("BUCHEMPFEHLUNG", REEL_WIDTH / 2, 114, 960);
  ctx.restore();

  // Title + optional Subtitle band (y = 212..424)
  const titleBoxX = 64;
  const titleBoxW = REEL_WIDTH - 128;
  const titleBoxY = 212;
  const titleBoxH = 210;

  const titleText =
    data.buchtitel?.trim() || (mode === "preview" ? "Buchtitel" : "");
  const subtitleText = data.untertitel?.trim() || "";
  const titleColor = data.buchtitel?.trim() ? INK : "#9CA3AF";

  const [subLayout] = subtitleText
    ? fitReelTextGroup(ctx, [subtitleText], {
        width: titleBoxW,
        height: 82,
        size: 36,
        minSize: 32,
        weight: "400",
        lineHeightFactor: 1.2,
      })
    : [
        {
          font: `400 36px ${REEL_BODY_FONT}`,
          size: 36,
          lines: [],
          lineHeight: 0,
          height: 0,
          shortened: false,
        },
      ];

  const subGap = subLayout.height > 0 ? 12 : 0;
  const [titleLayout] = fitReelTextGroup(ctx, [titleText], {
    width: titleBoxW,
    height: Math.max(60, titleBoxH - subLayout.height - subGap),
    size: subtitleText ? 54 : 60,
    minSize: 36,
    weight: "700",
    lineHeightFactor: 1.18,
  });

  const blockTop = centerTextVertically(ctx, titleBoxY, titleBoxH, [
    [titleLayout, 0],
    [subLayout, titleLayout.height + subGap],
  ]);
  drawTextLayout(ctx, titleLayout, titleBoxX, blockTop, titleBoxW, titleColor, true);
  if (subLayout.lines.length > 0) {
    drawTextLayout(
      ctx,
      subLayout,
      titleBoxX,
      blockTop + titleLayout.height + subGap,
      titleBoxW,
      MUTED_INK,
      true,
    );
  }
  shortened = shortened || titleLayout.shortened || subLayout.shortened;

  // Cover & rotated side-credit band (y = 442..1162)
  const coverZoneY = 442;
  const coverZoneH = 716;
  const coverMaxW = 450;
  const hasCredit = Boolean(
    data.buchtitel?.trim() || data.coverDesign?.trim() || data.verlag?.trim(),
  );
  const coverCenterX = hasCredit ? 500 : REEL_WIDTH / 2;
  const coverSlotX = coverCenterX - coverMaxW / 2;

  const coverImg = assets.coverImg;
  const fittedCover =
    coverImg && coverImg.width > 0 && coverImg.height > 0
      ? containImageBounds(coverImg, coverSlotX, coverZoneY, coverMaxW, coverZoneH)
      : null;
  const coverRect = fittedCover ?? {
    x: coverSlotX + 12,
    y: coverZoneY + 14,
    width: coverMaxW - 24,
    height: coverZoneH - 28,
  };

  if (fittedCover && coverImg) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = WHITE;
    ctx.fillRect(coverRect.x, coverRect.y, coverRect.width, coverRect.height);
    ctx.restore();

    ctx.drawImage(
      coverImg,
      coverRect.x,
      coverRect.y,
      coverRect.width,
      coverRect.height,
    );
  } else if (mode === "preview") {
    ctx.save();
    ctx.fillStyle = PLACEHOLDER_BG;
    drawRoundedRect(ctx, coverRect.x, coverRect.y, coverRect.width, coverRect.height, 14);
    ctx.fill();
    ctx.strokeStyle = PLACEHOLDER_BORDER;
    ctx.lineWidth = 4;
    ctx.setLineDash?.([14, 10]);
    ctx.stroke();
    ctx.setLineDash?.([]);
    ctx.fillStyle = "#9CA3AF";
    ctx.font = `600 36px ${REEL_BODY_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Buchcover",
      coverRect.x + coverRect.width / 2,
      coverRect.y + coverRect.height / 2,
    );
    ctx.restore();
  } else {
    // Clean minimal card in export mode when no cover was uploaded
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.14)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(coverRect.x, coverRect.y, coverRect.width, coverRect.height);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 3;
    ctx.strokeRect(coverRect.x, coverRect.y, coverRect.width, coverRect.height);
    ctx.restore();
    const [cardTitle] = fitReelTextGroup(ctx, [data.buchtitel?.trim() || "Buch"], {
      width: coverRect.width - 48,
      height: coverRect.height - 100,
      size: 42,
      minSize: 32,
      weight: "700",
    });
    const cardTitleY = centerTextVertically(ctx, coverRect.y, coverRect.height, [
      [cardTitle, 0],
    ]);
    drawTextLayout(
      ctx,
      cardTitle,
      coverRect.x + 24,
      cardTitleY,
      coverRect.width - 48,
      "#1E3A5F",
      true,
    );
  }

  // Rotated (-90°) side-credit to the right of the actual fitted cover
  if (hasCredit) {
    const creditLines: { text: string; bold: boolean }[] = [];
    if (data.buchtitel?.trim()) {
      creditLines.push({ text: data.buchtitel.trim(), bold: true });
    }
    const creditLine = getReelCoverCreditLine(data);
    if (creditLine) {
      creditLines.push({ text: creditLine, bold: false });
    }
    if (data.verlag?.trim()) {
      creditLines.push({ text: `Verlag: ${data.verlag.trim()}`, bold: false });
    }

    const creditLeft = Math.max(coverRect.x + coverRect.width + 26, 750);
    const creditRight = REEL_WIDTH - 40;
    const availThickness = Math.max(70, creditRight - creditLeft);
    const creditCenterX = creditLeft + availThickness / 2;
    const creditCenterY = coverRect.y + coverRect.height / 2;
    const maxCreditLen = Math.min(coverRect.height + 10, 700);

    // Choose font size so every line fits comfortably within maxCreditLen and availThickness
    ctx.save();
    let creditFontSize = 27;
    let creditLineH = 34;
    while (creditFontSize > 20) {
      creditLineH = Math.ceil(creditFontSize * 1.28);
      const totalThickness = creditLineH * creditLines.length;
      let widest = 0;
      for (const cl of creditLines) {
        ctx.font = `${cl.bold ? "700" : "400"} ${creditFontSize}px ${REEL_BODY_FONT}`;
        widest = Math.max(widest, ctx.measureText(cl.text).width);
      }
      if (widest <= maxCreditLen && totalThickness <= availThickness) break;
      creditFontSize -= 1;
    }
    creditLineH = Math.ceil(creditFontSize * 1.28);

    ctx.translate(creditCenterX, creditCenterY);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const startY = -((creditLines.length - 1) * creditLineH) / 2;
    creditLines.forEach((cl, idx) => {
      ctx.fillStyle = cl.bold ? INK : "#374151";
      ctx.font = `${cl.bold ? "700" : "400"} ${creditFontSize}px ${REEL_BODY_FONT}`;
      ctx.fillText(cl.text, 0, startY + idx * creditLineH, maxCreditLen);
    });
    ctx.restore();
  }

  // Slide 1 bullet list (y = 1200..1790, strict safe zone above footer at 1838)
  const authorLabel = getReelAuthorLabel(data.geschlecht);
  const autorName = data.autorName?.trim() || "";
  const bullets: string[] = [];
  if (autorName) bullets.push(`${authorLabel}: ${autorName}`);
  else if (mode === "preview") bullets.push(`${authorLabel}: Name`);

  if (data.erscheinungsjahr?.trim()) {
    bullets.push(`Erscheinungsjahr: ${data.erscheinungsjahr.trim()}`);
  }
  if (data.genre?.trim()) {
    bullets.push(`Genre: ${data.genre.trim()}`);
  }
  if (data.hintergrund?.trim()) {
    bullets.push(`Hintergrund: ${data.hintergrund.trim()}`);
  }

  const listShortened = drawBulletList(ctx, bullets, assets.bulletBook, {
    x: 80,
    width: REEL_WIDTH - 160,
    minTop: 1202,
    maxBottom: 1790,
    size: 46,
    minSize: 32,
    minGap: 24,
    maxGap: 48,
  });
  shortened = shortened || listShortened;

  drawReelFooter(ctx);
  return shortened;
}

function drawSlide2(
  ctx: ReelCanvasContextLike,
  data: ReelSlideData,
  assets: ReelImageAssets,
  mode: "preview" | "export",
): boolean {
  let shortened = false;

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  // Heading
  ctx.save();
  ctx.fillStyle = INK;
  ctx.font = `700 62px ${REEL_BODY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("Worum geht’s?", REEL_WIDTH / 2, 124, REEL_WIDTH - 120);
  ctx.restore();

  // Three cards (y = 256..1456, gap = 36 => total height 1128px for cards)
  const cardX = 88;
  const cardW = REEL_WIDTH - 176;
  const cardPadX = 48;
  const cardPadY = 30;
  const innerW = cardW - cardPadX * 2;
  const cardsTop = 256;
  const cardsBottom = 1456;
  const cardGap = 36;
  const totalCardsH = cardsBottom - cardsTop - cardGap * 2; // 1128

  const entries = [
    {
      label: "Thema",
      value: data.thema?.trim() || "",
      placeholder: "Thema eingeben",
    },
    {
      label: "Hauptfigur",
      value: data.hauptfigur?.trim() || "",
      placeholder: "Hauptfigur eingeben",
    },
    {
      label: "Inhalte",
      value: data.inhalte?.trim() || "",
      placeholder: "Inhalte eingeben",
    },
  ];

  const cardTexts = entries.map((e) =>
    e.value
      ? `${e.label}: ${e.value}`
      : mode === "preview"
        ? `${e.label}: ${e.placeholder}`
        : `${e.label}: –`,
  );

  // Measure wrapped lines at shared font size so longer cards receive proportionally more height
  ctx.save();
  let chosenSize = 46;
  let lineHeight = 0;
  let wrappedLines: string[][] = [];
  for (;;) {
    ctx.font = `700 ${chosenSize}px ${REEL_BODY_FONT}`;
    lineHeight = Math.ceil(chosenSize * 1.28);
    wrappedLines = cardTexts.map((t) => wrapReelText(ctx, t, innerW - 6));
    const totalNeeded = wrappedLines.reduce(
      (sum, lines) => sum + Math.max(310, lines.length * lineHeight + cardPadY * 2),
      0,
    );
    if (totalNeeded <= totalCardsH || chosenSize <= 32) break;
    chosenSize = Math.max(chosenSize - 2, 32);
  }
  ctx.restore();

  // Compute proportional card heights with floor 310px
  const baseH = 310;
  const neededHeights = wrappedLines.map(
    (lines) => Math.max(baseH, lines.length * lineHeight + cardPadY * 2),
  );
  const sumNeeded = neededHeights.reduce((a, b) => a + b, 0);
  const extraSpace = Math.max(0, totalCardsH - sumNeeded);
  const weights = neededHeights.map((h) => h);
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  const cardHeights = neededHeights.map((h, i) => {
    const share = (extraSpace * weights[i]) / weightSum;
    return Math.round(
      sumNeeded > totalCardsH
        ? (totalCardsH * h) / sumNeeded
        : h + share,
    );
  });
  // Fix rounding drift on the last card
  cardHeights[2] += totalCardsH - cardHeights.reduce((a, b) => a + b, 0);

  let cy = cardsTop;
  entries.forEach((entry, idx) => {
    const ch = cardHeights[idx];

    ctx.save();
    ctx.fillStyle = WHITE;
    ctx.fillRect(cardX, cy, cardW, ch);
    ctx.strokeStyle = CARD_BORDER;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cardX, cy, cardW, ch);
    ctx.restore();

    const [layout] = fitReelTextGroup(ctx, [cardTexts[idx]], {
      width: innerW,
      height: Math.max(60, ch - cardPadY * 2),
      size: chosenSize,
      minSize: 32,
      weight: "700",
      lineHeightFactor: 1.28,
    });
    shortened = shortened || layout.shortened;

    const textColor = entry.value ? INK : "#9CA3AF";
    const ty = centerTextVertically(ctx, cy + cardPadY, ch - cardPadY * 2, [
      [layout, 0],
    ]);
    drawTextLayout(ctx, layout, cardX + cardPadX, ty, innerW, textColor, true);

    cy += ch + cardGap;
  });

  // Bottom watercolor illustrations (strictly above REEL_CONTENT_MAX_Y = 1810)
  if (assets.decorOpenBook?.width && assets.decorOpenBook.height) {
    const b = containImageBounds(assets.decorOpenBook, 150, 1530, 380, 240);
    if (b) ctx.drawImage(assets.decorOpenBook, b.x, b.y, b.width, b.height);
  }
  if (assets.decorBookStack?.width && assets.decorBookStack.height) {
    const b = containImageBounds(assets.decorBookStack, 675, 1485, 225, 305);
    if (b) ctx.drawImage(assets.decorBookStack, b.x, b.y, b.width, b.height);
  }

  drawReelFooter(ctx);
  return shortened;
}

function drawSlide3(
  ctx: ReelCanvasContextLike,
  data: ReelSlideData,
  assets: ReelImageAssets,
  mode: "preview" | "export",
): boolean {
  let shortened = false;

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  // Heading: grammatically correct (Autorin / Autor / Autoren / custom)
  const heading = getReelAuthorSlideHeading(data.geschlecht);
  const [headingLayout] = fitReelTextGroup(ctx, [heading], {
    width: REEL_WIDTH - 120,
    height: 150,
    size: 62,
    minSize: 40,
    weight: "700",
    lineHeightFactor: 1.15,
  });
  const headingY = 120;
  drawTextLayout(
    ctx,
    headingLayout,
    60,
    headingY,
    REEL_WIDTH - 120,
    INK,
    true,
  );
  shortened = shortened || headingLayout.shortened;

  const headingBottom = headingY + headingLayout.height;

  // Build Slide 3 bullets
  const bullets: string[] = [];
  if (data.autorName?.trim()) bullets.push(data.autorName.trim());
  else if (mode === "preview") bullets.push("Autorname");
  if (data.autorHerkunft?.trim()) bullets.push(data.autorHerkunft.trim());
  if (data.autorBeruf?.trim()) bullets.push(data.autorBeruf.trim());
  if (data.autorStil?.trim()) bullets.push(`Stil: ${data.autorStil.trim()}`);

  // Decide portrait size based on how much text must fit below
  const totalChars = bullets.reduce((sum, s) => sum + s.length, 0);
  const hasPortrait = Boolean(assets.autorImg?.width && assets.autorImg.height);
  const showPortraitSlot = hasPortrait || mode === "preview";

  const bulletsMaxBottom = 1525;
  let bulletsMinTop = headingBottom + 130;

  if (showPortraitSlot) {
    const portraitMaxW = 760;
    const portraitMaxH = totalChars > 180 ? 450 : totalChars > 125 ? 495 : 540;
    const portraitTop = headingBottom + 44;

    if (hasPortrait && assets.autorImg) {
      const fitted = containImageBounds(
        assets.autorImg,
        (REEL_WIDTH - portraitMaxW) / 2,
        portraitTop,
        portraitMaxW,
        portraitMaxH,
      );
      if (fitted) {
        ctx.drawImage(
          assets.autorImg,
          fitted.x,
          fitted.y,
          fitted.width,
          fitted.height,
        );
        bulletsMinTop = fitted.y + fitted.height + 44;
      } else {
        bulletsMinTop = portraitTop + portraitMaxH + 44;
      }
    } else {
      const placeholderSize = portraitMaxH;
      const portraitX = (REEL_WIDTH - placeholderSize) / 2;
      ctx.save();
      ctx.fillStyle = PLACEHOLDER_BG;
      drawRoundedRect(ctx, portraitX, portraitTop, placeholderSize, placeholderSize, 24);
      ctx.fill();
      ctx.strokeStyle = PLACEHOLDER_BORDER;
      ctx.lineWidth = 4;
      ctx.setLineDash?.([14, 10]);
      ctx.stroke();
      ctx.setLineDash?.([]);
      ctx.fillStyle = "#9CA3AF";
      ctx.font = `600 36px ${REEL_BODY_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        "Autorfoto",
        portraitX + placeholderSize / 2,
        portraitTop + placeholderSize / 2,
      );
      ctx.restore();
      bulletsMinTop = portraitTop + placeholderSize + 44;
    }
  }

  const listShortened = drawBulletList(ctx, bullets, assets.bulletBook, {
    x: 84,
    width: REEL_WIDTH - 168,
    minTop: bulletsMinTop,
    maxBottom: bulletsMaxBottom,
    size: 46,
    minSize: 32,
    minGap: 22,
    maxGap: 44,
  });
  shortened = shortened || listShortened;

  // Bottom watercolor illustration (strictly above REEL_CONTENT_MAX_Y = 1810)
  if (assets.decorBookLaptop?.width && assets.decorBookLaptop.height) {
    const b = containImageBounds(assets.decorBookLaptop, 415, 1550, 250, 235);
    if (b) ctx.drawImage(assets.decorBookLaptop, b.x, b.y, b.width, b.height);
  }

  drawReelFooter(ctx);
  return shortened;
}

/**
 * Draws one 9:16 Reel slide (1080 × 1920) and returns whether any text needed an ellipsis.
 */
export function drawReelSlide(
  ctx: ReelCanvasContextLike,
  data: ReelSlideData,
  slideNumber: ReelSlideNumber,
  assets: ReelImageAssets,
  options?: DrawReelSlideOptions,
): boolean {
  const mode = options?.mode ?? "export";
  switch (slideNumber) {
    case 1:
      return drawSlide1(ctx, data, assets, mode);
    case 2:
      return drawSlide2(ctx, data, assets, mode);
    case 3:
      return drawSlide3(ctx, data, assets, mode);
  }
}
