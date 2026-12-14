import {
  BUCHVIDEO_PLURAL_AUTHOR_HEADINGS,
  type BuchvideoAspect,
  type BuchvideoSlideData,
  type BuchvideoSlideNumber,
} from "@/lib/buchvideo-types";

export interface CanvasImageLike {
  width: number;
  height: number;
}

export interface CanvasContextLike {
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
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): Pick<TextMetrics, "width" | "actualBoundingBoxAscent" | "actualBoundingBoxDescent">;
  drawImage(
    image: CanvasImageLike,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  drawImage(
    image: CanvasImageLike,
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

export interface SlideImageAssets {
  bgSlide1?: CanvasImageLike | null;
  bgContent?: CanvasImageLike | null;
  logo?: CanvasImageLike | null;
  coverImg?: CanvasImageLike | null;
  autorImg?: CanvasImageLike | null;
}

export const NAVY = "#002060";
export const NAVY_ACCENT = "#1F497D";
export const GOLD = "#FFC000";
export const WHITE = "#FFFFFF";
export const INK = "#111827";
export const MUTED_INK = "#374151";

const SLIDE_FONT = '"Century Gothic", "BuchvideoJost", sans-serif';

export function getSlideDimensions(aspect: BuchvideoAspect): {
  width: number;
  height: number;
} {
  return aspect === "16:9"
    ? { width: 1920, height: 1080 }
    : { width: 1080, height: 1920 };
}

function drawRoundedRect(
  ctx: CanvasContextLike,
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

function drawImageCover(
  ctx: CanvasContextLike,
  img: CanvasImageLike,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img.width || !img.height) return;
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let drawW = w;
  let drawH = h;
  let drawX = x;
  let drawY = y;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    drawX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    drawY = y - (drawH - h) / 2;
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function containImageBounds(
  img: CanvasImageLike,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img.width || !img.height) return;
  const scale = Math.min(w / img.width, h / img.height);
  const width = img.width * scale;
  const height = img.height * scale;
  return { x: x + (w - width) / 2, y: y + (h - height) / 2, width, height };
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function wrapText(ctx: CanvasContextLike, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";

  // Slide fields are short prose. Ignore manual whitespace so pasted text
  // doesn't waste scarce lines on empty paragraphs.
  for (const word of text.match(/\S+/g) ?? []) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= width) {
      line = candidate;
      continue;
    }

    if (line) lines.push(line);
    if (ctx.measureText(word).width <= width) {
      line = word;
      continue;
    }

    line = "";
    for (const { segment } of graphemes.segment(word)) {
      if (line && ctx.measureText(line + segment).width > width) {
        lines.push(line);
        line = "";
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

interface TextFit {
  width: number | number[];
  height: number;
  size: number;
  minSize: number;
  weight?: "400" | "600" | "700";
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
  ctx: CanvasContextLike,
  texts: string[],
  { width, height, size, minSize, weight = "400" }: TextFit,
): TextLayout[] {
  const widths = typeof width === "number" ? texts.map(() => width) : width;
  ctx.save();
  let font: string;
  let lineHeight: number;
  let lineBudget: number;
  let wrapped: string[][];

  // All items in a group use the same legible size and share vertical space.
  for (;;) {
    font = `${weight} ${size}px ${SLIDE_FONT}`;
    ctx.font = font;
    lineHeight = Math.ceil(size * 1.3);
    lineBudget = Math.floor(height / lineHeight);
    wrapped = texts.map((text, index) => wrapText(ctx, text, widths[index] - 6));
    const lineCount = wrapped.reduce((total, lines) => total + lines.length, 0);
    if (lineCount <= lineBudget || size === minSize) break;
    size = Math.max(size - 2, minSize);
  }

  // Reserve the first line for every non-empty item before allocating more.
  const kept = wrapped.map((lines) => Math.min(1, lines.length));
  let spare = lineBudget - kept.reduce((total, count) => total + count, 0);
  while (spare > 0) {
    const previousSpare = spare;
    for (let i = 0; i < kept.length && spare > 0; i++) {
      if (kept[i] < wrapped[i].length) {
        kept[i]++;
        spare--;
      }
    }
    if (spare === previousSpare) break;
  }

  const result = wrapped.map((lines, index) => {
    const visible = lines.slice(0, kept[index]);
    const shortened = visible.length < lines.length;
    if (shortened) {
      const last = visible.length - 1;
      const segments = Array.from(graphemes.segment(visible[last]), ({ segment }) => segment);
      while (segments.length && ctx.measureText(segments.join("").trimEnd() + "…").width > widths[index] - 6) {
        segments.pop();
      }
      visible[last] = segments.join("").trimEnd() + "…";
    }
    return { font, size, lines: visible, lineHeight, height: visible.length * lineHeight, shortened };
  });
  ctx.restore();
  return result;
}

function drawTextLayout(
  ctx: CanvasContextLike,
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
  ctx.rect(x, y, width, text.height);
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
  ctx: CanvasContextLike,
  y: number,
  height: number,
  blocks: [text: TextLayout, offset: number][],
): number {
  let inkTop = Infinity;
  let inkBottom = -Infinity;
  ctx.save();
  ctx.textBaseline = "top";
  for (const [text, offset] of blocks) {
    ctx.font = text.font;
    for (const [index, line] of text.lines.entries()) {
      const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(line);
      const baselineY = offset + index * text.lineHeight;
      inkTop = Math.min(inkTop, Math.max(offset, baselineY - actualBoundingBoxAscent));
      inkBottom = Math.max(inkBottom, Math.min(offset + text.height, baselineY + actualBoundingBoxDescent));
    }
  }
  ctx.restore();
  return y + (height - inkTop - inkBottom) / 2;
}

function drawLogo(
  ctx: CanvasContextLike,
  logo: CanvasImageLike | null | undefined,
  x: number,
  y: number,
  size: number,
) {
  if (!logo || !logo.width || !logo.height) return;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.16)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  const bounds = containImageBounds(logo, x, y, size, size);
  if (bounds) ctx.drawImage(logo, bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.restore();
}

const LANDSCAPE_LOGO_TOP = 70;
const LANDSCAPE_HEADING_TOP = 98;
const LANDSCAPE_CHAIR_WIDTH = 660;
const LANDSCAPE_CHAIR_INSET = LANDSCAPE_CHAIR_WIDTH + 60;
const LANDSCAPE_CHAIR_BOX_HEIGHT = 675;
const LANDSCAPE_CHAIR_BOTTOM_MARGIN = 95;
const PORTRAIT_CHAIR_WIDTH = 580;
const PORTRAIT_CHAIR_HEIGHT = 510;
const PORTRAIT_CHAIR_BOTTOM_MARGIN = 76;
const PORTRAIT_CHAIR_INSET = PORTRAIT_CHAIR_HEIGHT + PORTRAIT_CHAIR_BOTTOM_MARGIN;
const SECTION_CONTENT_GAP = 60;
const PORTRAIT_LOGO_TOP = 136;
const PORTRAIT_LOGO_SIZE = 230;
const PORTRAIT_BODY_PREFERRED_TOP = 526;
const PORTRAIT_BODY_MIN_TOP = PORTRAIT_LOGO_TOP + PORTRAIT_LOGO_SIZE + 12;

function drawSlideLogo(ctx: CanvasContextLike, logo: SlideImageAssets["logo"], width: number, isWide: boolean) {
  drawLogo(ctx, logo, width - (isWide ? 250 : 280), isWide ? LANDSCAPE_LOGO_TOP : PORTRAIT_LOGO_TOP, isWide ? 200 : PORTRAIT_LOGO_SIZE);
}

function landscapeTextWidth(width: number, x: number): number {
  return width - LANDSCAPE_CHAIR_INSET - x - 28;
}

function fitBlockTop(height: number, minTop: number, bottom: number, preferredTop: number): number {
  return Math.max(minTop, Math.min(preferredTop, bottom - height));
}

function packedHeight(heights: number[], gap: number): number {
  return heights.reduce((sum, height) => sum + height, 0) + gap * Math.max(0, heights.length - 1);
}

function distributeRows(
  y: number,
  preferredBottom: number,
  heights: number[],
  minGap: number,
  maxGap: number,
) {
  const contentHeight = heights.reduce((total, height) => total + height, 0);
  const gaps = heights.length - 1;
  const spareHeight = preferredBottom - y - contentHeight;
  const gap = Math.min(maxGap, Math.max(minGap, spareHeight / Math.max(1, gaps)));
  const inset = Math.max(0, spareHeight - gap * gaps) / 2;
  return { y: y + inset, gap };
}

function drawContentBackground(
  ctx: CanvasContextLike,
  bgContent: CanvasImageLike | null | undefined,
  w: number,
  h: number,
  aspect: BuchvideoAspect,
) {
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, w, h);

  const isWide = aspect === "16:9";
  const width = isWide ? LANDSCAPE_CHAIR_WIDTH : PORTRAIT_CHAIR_WIDTH;
  const height = isWide ? LANDSCAPE_CHAIR_BOX_HEIGHT : PORTRAIT_CHAIR_HEIGHT;
  const x = isWide ? w - LANDSCAPE_CHAIR_INSET : (w - width) / 2;
  const bottom = h - (isWide ? LANDSCAPE_CHAIR_BOTTOM_MARGIN : PORTRAIT_CHAIR_BOTTOM_MARGIN);
  const centerX = x + width / 2;
  if (!bgContent?.width || !bgContent.height) {
    return { centerX, bottom, width };
  }

  // The illustration asset has empty space above the chair that isn't needed in its own area.
  const top = Math.floor(bgContent.height * 0.27);
  const sourceHeight = bgContent.height - top;
  const scale = Math.min(width / bgContent.width, height / sourceHeight);
  const targetWidth = bgContent.width * scale;
  const targetHeight = sourceHeight * scale;
  const targetY = bottom - (height + targetHeight) / 2;
  ctx.drawImage(
    bgContent, 0, top, bgContent.width, sourceHeight,
    centerX - targetWidth / 2, targetY, targetWidth, targetHeight,
  );
  return { centerX, bottom: targetY + targetHeight, width: targetWidth };
}

function drawAuthorPortrait(
  ctx: CanvasContextLike,
  image: CanvasImageLike,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const padding = 10;
  const scale = Math.min((width - padding * 2) / image.width, (height - padding * 2) / image.height);
  const photoWidth = image.width * scale;
  const photoHeight = image.height * scale;
  const photoX = x + (width - photoWidth) / 2;
  const photoY = y + (height - photoHeight) / 2;

  ctx.save();
  ctx.shadowColor = "rgba(0, 32, 96, 0.16)";
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = WHITE;
  drawRoundedRect(ctx, photoX - padding, photoY - padding, photoWidth + padding * 2, photoHeight + padding * 2, 12);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, photoX - padding, photoY - padding, photoWidth + padding * 2, photoHeight + padding * 2, 12);
  ctx.stroke();
  ctx.drawImage(image, photoX, photoY, photoWidth, photoHeight);
  ctx.restore();
}

function layoutLabeledRows(
  ctx: CanvasContextLike,
  rows: [label: string, value: string][],
  { width, height, size, gap, stacked = false }: {
    width: number; height: number; size: number; gap: number; stacked?: boolean;
  },
) {
  const visibleRows = rows
    .map(([label, value]) => ({ label, value: value?.trim() ?? "" }))
    .filter(({ value }) => value !== "");
  if (visibleRows.length === 0) return null;

  ctx.save();
  ctx.font = `700 ${size}px ${SLIDE_FONT}`;
  const labelWidths = visibleRows.map(({ label }) => Math.ceil(ctx.measureText(label).width) + 8);
  ctx.restore();

  const columnGap = 18;
  const labelHeight = stacked ? Math.ceil(size * 1.2) : 0;
  const valueWidths = labelWidths.map((labelWidth) => stacked ? width : width - labelWidth - columnGap);
  const values = fitTextGroup(ctx, visibleRows.map(({ value }) => value), {
    width: valueWidths,
    height: height - gap * (visibleRows.length - 1) - labelHeight * visibleRows.length,
    size,
    minSize: 34,
  });
  return {
    heights: values.map((value) => value.height + labelHeight),
    shortened: values.some((value) => value.shortened),
    draw(x: number, y: number, rowGap: number) {
      values.forEach((value, index) => {
        const labelWidth = stacked ? width : labelWidths[index];
        ctx.save();
        ctx.font = `700 ${value.size}px ${SLIDE_FONT}`;
        ctx.fillStyle = NAVY;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(visibleRows[index].label, x, y, labelWidth);
        ctx.restore();
        const valueX = stacked ? x : x + labelWidth + columnGap;
        drawTextLayout(ctx, value, valueX, y + labelHeight, valueWidths[index]);
        y += value.height + labelHeight + rowGap;
      });
    },
  };
}

function layoutBookTitle(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  width: number,
  isWide: boolean,
) {
  const maxHeight = isWide ? 484 : 555;
  const textWidth = width - 72;
  const [subtitle] = fitTextGroup(ctx, [data.untertitel ?? ""], {
    width: textWidth, height: Math.floor(maxHeight * 0.4), size: 42, minSize: 32,
  });
  const gap = subtitle.height > 0 ? 14 : 0;
  const [title] = fitTextGroup(ctx, [data.buchtitel?.trim() || "Buchtitel"], {
    width: textWidth, height: maxHeight - subtitle.height - gap - 54,
    size: 72, minSize: 44, weight: "700",
  });
  const subtitleOffset = title.height + gap;
  return {
    title, subtitle, subtitleOffset,
    height: isWide ? maxHeight : Math.max(220, subtitleOffset + subtitle.height + 54),
    badgeGap: isWide ? 32 : 24,
    badgeHeight: 154,
  };
}

function drawBookTitle(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  { x, y, width }: { x: number; y: number; width: number },
  { title, subtitle, subtitleOffset, height, badgeGap, badgeHeight }: ReturnType<typeof layoutBookTitle>,
): boolean {
  const textWidth = width - 72;
  const titleY = centerTextVertically(ctx, y, height, [[title, 0], [subtitle, subtitleOffset]]);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.30)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = NAVY;
  ctx.fillRect(x, y, width, height);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 10, y + 10, width - 20, height - 20);
  ctx.restore();

  drawTextLayout(ctx, title, x + 36, titleY, textWidth, WHITE, true);
  drawTextLayout(ctx, subtitle, x + 36, titleY + subtitleOffset, textWidth, "#F3F4F6", true);

  const badgeX = x + 30;
  const badgeY = y + height + badgeGap;
  const badgeWidth = width - 60;
  const authorWidth = badgeWidth - 48;
  const [author] = fitTextGroup(ctx, [data.autorName?.trim() || "Autor"], {
    width: authorWidth, height: badgeHeight - 24, size: 46, minSize: 32, weight: "700",
  });
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  drawRoundedRect(ctx, badgeX, badgeY, badgeWidth, badgeHeight, 16);
  ctx.fill();
  ctx.restore();
  drawTextLayout(ctx, author, badgeX + 24, centerTextVertically(ctx, badgeY, badgeHeight, [[author, 0]]), authorWidth, INK, true);

  return title.shortened || subtitle.shortened || author.shortened;
}

function drawSlide1(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
): boolean {
  const { width: w, height: h } = getSlideDimensions(aspect);
  const isWide = aspect === "16:9";

  ctx.fillStyle = "#efe3d0";
  ctx.fillRect(0, 0, w, h);
  if (assets.bgSlide1) {
    drawImageCover(ctx, assets.bgSlide1, 0, 0, w, h);
  }
  ctx.fillStyle = "rgba(255, 248, 236, 0.22)";
  ctx.fillRect(0, 0, w, h);
  drawSlideLogo(ctx, assets.logo, w, isWide);

  const coverWidth = isWide ? 500 : 480;
  const coverHeight = isWide ? 740 : 650;
  const coverX = isWide ? 120 : (w - coverWidth) / 2;
  const coverY = (h - coverHeight) / 2;
  const frame = 7;
  const cover = assets.coverImg;
  const slot = {
    x: coverX + frame, y: coverY + frame, width: coverWidth - 2 * frame, height: coverHeight - 2 * frame,
  };
  const fitted = cover && containImageBounds(cover, slot.x, slot.y, slot.width, slot.height);
  const image = fitted || slot;
  const banner = isWide ? { x: 700, y: 278, width: w - 790 } : { x: 66, y: 0, width: w - 132 };
  const title = layoutBookTitle(ctx, data, banner.width, isWide);
  if (!isWide) {
    const coverGap = 28;
    const framedHeight = image.height + 2 * frame;
    const height = framedHeight + coverGap + title.height + title.badgeGap + title.badgeHeight;
    const top = fitBlockTop(height, 350, h - 120, h * 0.57 - height / 2);
    image.y = top + frame;
    banner.y = top + framedHeight + coverGap;
  }

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = GOLD;
  ctx.fillRect(image.x - frame, image.y - frame, image.width + 2 * frame, image.height + 2 * frame);
  ctx.restore();

  if (cover && fitted) {
    ctx.drawImage(cover, image.x, image.y, image.width, image.height);
  } else {
    ctx.save();
    ctx.fillStyle = WHITE;
    ctx.fillRect(image.x, image.y, image.width, image.height);
    ctx.fillStyle = MUTED_INK;
    ctx.font = `600 36px ${SLIDE_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Buchcover", image.x + image.width / 2, image.y + image.height / 2);
    ctx.restore();
  }

  return drawBookTitle(ctx, data, banner, title);
}

function layoutSectionHeading(
  ctx: CanvasContextLike,
  label: string,
  x: number,
  { width, size, height = Math.ceil(size * 1.3) }: {
    width: number; size: number; height?: number;
  },
) {
  const [heading] = fitTextGroup(ctx, [label], {
    width, height, size, minSize: 38, weight: "700",
  });
  return {
    height: heading.height + 16,
    shortened: heading.shortened,
    portraitTop: centerTextVertically(ctx, PORTRAIT_LOGO_TOP, PORTRAIT_LOGO_SIZE, [[heading, 0]]),
    draw(y: number) {
      drawTextLayout(ctx, heading, x, y, width, NAVY);
      ctx.save();
      ctx.fillStyle = GOLD;
      ctx.fillRect(x, y + heading.height + 10, 160, 6);
      ctx.restore();
    },
  };
}

function drawDetailsSlide(
  ctx: CanvasContextLike,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
  { title, rows, stacked, isAuthor, photo }: {
    title: string; rows: [string, string][]; stacked?: boolean;
    isAuthor?: boolean; photo?: CanvasImageLike | null;
  },
): boolean {
  const { width: w, height: h } = getSlideDimensions(aspect);
  const isWide = aspect === "16:9";
  drawContentBackground(ctx, photo ? null : assets.bgContent, w, h, aspect);
  const x = isWide ? 110 : 85;
  const bottom = isWide ? h - 46 : photo ? h - 120 : h - PORTRAIT_CHAIR_INSET - 24;
  const heading = layoutSectionHeading(ctx, title, x, {
    width: isWide && isAuthor ? 850 : 680,
    height: isAuthor ? (isWide ? 152 : 200) : undefined,
    size: isWide ? 52 : 58,
  });
  // When the author heading wraps, make the photo smaller rather than cutting the biography.
  const photoHeight = !isWide && photo ? Math.min(430 - heading.height, 20 + 500 * photo.height / photo.width) : 0;
  const photoOffset = photoHeight ? photoHeight + 30 : 0;
  const landscapeRowsTop = LANDSCAPE_HEADING_TOP + heading.height + SECTION_CONTENT_GAP;
  const portraitMinTop = Math.max(PORTRAIT_BODY_MIN_TOP, heading.portraitTop + heading.height + 34);
  const minRowsTop = isWide ? landscapeRowsTop : portraitMinTop + photoOffset;
  let gap = isWide ? (isAuthor ? 25 : 28) : stacked ? 24 : 30;
  const rowLayout = {
    width: isWide ? (photo ? 1280 : landscapeTextWidth(w, x)) : w - 170,
    height: bottom - minRowsTop,
    size: isWide ? 42 : 44,
    stacked: !isWide && stacked,
  };
  let content = layoutLabeledRows(ctx, rows, { ...rowLayout, gap });
  if (!isWide && content?.shortened) {
    gap = 12;
    content = layoutLabeledRows(ctx, rows, { ...rowLayout, gap });
  }
  if (isWide) {
    drawSlideLogo(ctx, assets.logo, w, true);
    heading.draw(LANDSCAPE_HEADING_TOP);
    if (photo) drawAuthorPortrait(ctx, photo, w - 480, landscapeRowsTop, 420, 610);
    if (content) {
      const spacing = distributeRows(landscapeRowsTop, h * 0.83, content.heights, gap, stacked ? 178 : 136);
      content.draw(x, spacing.y, spacing.gap);
    }
  } else {
    const rowsHeight = content ? packedHeight(content.heights, gap) : 0;
    const bodyY = fitBlockTop(rowsHeight + photoOffset, portraitMinTop, bottom, PORTRAIT_BODY_PREFERRED_TOP);
    if (photo) drawLogo(ctx, assets.logo, w - 215, PORTRAIT_LOGO_TOP + (PORTRAIT_LOGO_SIZE - 130) / 2, 130);
    else drawSlideLogo(ctx, assets.logo, w, false);
    heading.draw(heading.portraitTop);
    if (photo) drawAuthorPortrait(ctx, photo, (w - 520) / 2, bodyY, 520, photoHeight);
    content?.draw(x, bodyY + photoOffset, gap);
  }
  return heading.shortened || (content?.shortened ?? false);
}

function drawSlide2(ctx: CanvasContextLike, data: BuchvideoSlideData, aspect: BuchvideoAspect, assets: SlideImageAssets): boolean {
  return drawDetailsSlide(ctx, aspect, assets, {
    title: "Auf einen Blick",
    rows: [
      ["Erscheinungsjahr:", data.erscheinungsjahr],
      ["Genre:", data.genre],
      ["Verlag:", data.verlag],
      ["Cover:", data.coverInfo],
      ["Besonderheit:", data.besonderheit],
    ],
  });
}

function drawSlide3(ctx: CanvasContextLike, data: BuchvideoSlideData, aspect: BuchvideoAspect, assets: SlideImageAssets): boolean {
  return drawDetailsSlide(ctx, aspect, assets, {
    title: "Worum geht’s?",
    stacked: true,
    rows: [
      ["Hauptfigur:", data.hauptfigur],
      ["Thema:", data.thema],
      ["Inhalt:", data.inhalt],
      ["Schwerpunkt:", data.schwerpunkt],
    ],
  });
}

function drawSlide4(ctx: CanvasContextLike, data: BuchvideoSlideData, aspect: BuchvideoAspect, assets: SlideImageAssets): boolean {
  const photo = assets.autorImg?.width && assets.autorImg.height ? assets.autorImg : null;
  const authorHeading = data.autorHeading?.trim() || "Der/die Autor/in";
  const nameLabel = BUCHVIDEO_PLURAL_AUTHOR_HEADINGS.includes(authorHeading) ? "Namen:" : "Name:";
  return drawDetailsSlide(ctx, aspect, assets, {
    title: authorHeading,
    isAuthor: true,
    photo,
    rows: [
      [nameLabel, data.autorDisplayName?.trim() || data.autorName],
      ["Herkunft:", data.autorHerkunft],
      ["Beruf:", data.autorBeruf],
      ["Schreibstil:", data.autorStil],
      ["Motivation:", data.autorMotivation],
    ],
  });
}

function drawSlide5(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
): boolean {
  const { width: w, height: h } = getSlideDimensions(aspect);
  const isWide = aspect === "16:9";
  const chair = drawContentBackground(ctx, assets.bgContent, w, h, aspect);

  const startX = isWide ? 110 : 85;
  const bottom = isWide ? h - 70 : h - PORTRAIT_CHAIR_INSET - 24;
  const gap = isWide ? 30 : 32;
  const listWidth = isWide ? landscapeTextWidth(w, startX) : w - 170;
  const textWidth = listWidth - 48;

  const heading = layoutSectionHeading(ctx, "Zusammenfassung:", startX, {
    width: 680, size: isWide ? 52 : 58,
  });
  const startY = isWide ? LANDSCAPE_HEADING_TOP + heading.height + SECTION_CONTENT_GAP : PORTRAIT_BODY_MIN_TOP;
  const footerSize = isWide ? 38 : 42;
  const bullets = (data.zusammenfassung ?? []).slice(0, 4).filter((bullet) => bullet?.trim());
  const points = bullets.length ? bullets : ["Punkt 1", "Punkt 2", "Punkt 3", "Punkt 4"];
  const texts = fitTextGroup(ctx, points, {
    width: textWidth, height: bottom - startY - gap * (points.length - 1),
    size: isWide ? 42 : 52, minSize: 34, weight: "600",
  });
  const heights = texts.map((text) => text.height);
  drawSlideLogo(ctx, assets.logo, w, isWide);
  heading.draw(isWide ? LANDSCAPE_HEADING_TOP : heading.portraitTop);
  const spacing = isWide
    ? distributeRows(startY, h * 0.83 - 48, heights, gap, 136)
    : { y: fitBlockTop(packedHeight(heights, gap), startY, bottom, PORTRAIT_BODY_PREFERRED_TOP), gap };
  let y = spacing.y;
  for (const text of texts) {
    ctx.save();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(startX + 15, y + text.lineHeight / 2, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawTextLayout(ctx, text, startX + 48, y, textWidth);
    y += text.height + spacing.gap;
  }

  ctx.save();
  ctx.fillStyle = NAVY;
  ctx.font = `600 ${footerSize}px ${SLIDE_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("mehr auf BuchArena.org", chair.centerX, chair.bottom + 8, chair.width);
  ctx.restore();
  return texts.some((text) => text.shortened);
}

/** Draws the slide and reports whether any text needed an ellipsis. */
export function drawBuchvideoSlide(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  slideNumber: BuchvideoSlideNumber,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
): boolean {
  switch (slideNumber) {
    case 1:
      return drawSlide1(ctx, data, aspect, assets);
    case 2:
      return drawSlide2(ctx, data, aspect, assets);
    case 3:
      return drawSlide3(ctx, data, aspect, assets);
    case 4:
      return drawSlide4(ctx, data, aspect, assets);
    case 5:
      return drawSlide5(ctx, data, aspect, assets);
  }
}
