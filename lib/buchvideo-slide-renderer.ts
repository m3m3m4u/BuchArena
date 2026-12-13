import type {
  BuchvideoAspect,
  BuchvideoSlideData,
  BuchvideoSlideNumber,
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
  measureText(text: string): { width: number };
  drawImage(
    image: CanvasImageLike,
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
}

export const NAVY = "#002060";
export const NAVY_ACCENT = "#1F497D";
export const GOLD = "#FFC000";
export const WHITE = "#FFFFFF";
export const INK = "#111827";
export const MUTED_INK = "#374151";

export const FONT_DISPLAY = '"BuchvideoCinzel", Georgia, serif';
export const FONT_BODY = '"BuchvideoJost", "Century Gothic", sans-serif';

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

function drawImageContain(
  ctx: CanvasContextLike,
  img: CanvasImageLike,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!img.width || !img.height) return;
  const scale = Math.min(w / img.width, h / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const drawX = x + (w - drawW) / 2;
  const drawY = y + (h - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function wrapText(
  ctx: CanvasContextLike,
  text: string,
  maxWidth: number,
): string[] {
  const cleaned = (text || "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  const paragraphs = cleaned.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = "";
      }

      // If a single word exceeds maxWidth, break cleanly by characters
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = "";
        for (const ch of word) {
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawFittedText(
  ctx: CanvasContextLike,
  text: string,
  opts: {
    x: number;
    y: number;
    maxWidth: number;
    maxLines: number;
    fontSize: number;
    minFontSize?: number;
    weight?: "400" | "600" | "700";
    fontFamily?: string;
    color?: string;
    align?: CanvasTextAlign;
    lineHeightRatio?: number;
  },
): number {
  const family = opts.fontFamily ?? FONT_BODY;
  const weight = opts.weight ?? "400";
  const minSize = opts.minFontSize ?? Math.max(18, Math.round(opts.fontSize * 0.65));
  const lineRatio = opts.lineHeightRatio ?? 1.28;

  let size = opts.fontSize;
  let lines: string[] = [];

  while (size >= minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    lines = wrapText(ctx, text, opts.maxWidth);
    if (lines.length <= opts.maxLines) break;
    size -= 2;
  }

  if (lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    const lastIdx = lines.length - 1;
    let last = lines[lastIdx];
    while (last.length > 3 && ctx.measureText(last + "…").width > opts.maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lastIdx] = last + "…";
  }

  ctx.save();
  ctx.fillStyle = opts.color ?? INK;
  ctx.textAlign = opts.align ?? "left";
  ctx.textBaseline = "top";
  ctx.font = `${weight} ${size}px ${family}`;

  const lineH = size * lineRatio;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], opts.x, opts.y + i * lineH);
  }
  ctx.restore();

  return lines.length * lineH;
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
  drawImageContain(ctx, logo, x, y, size, size);
  ctx.restore();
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

  if (bgContent && bgContent.width && bgContent.height) {
    ctx.save();
    if (aspect === "16:9") {
      // Right-hand decorative armchair illustration preserving aspect ratio
      const targetW = 700;
      const targetH = (targetW / bgContent.width) * bgContent.height;
      ctx.globalAlpha = 0.95;
      ctx.drawImage(bgContent, w - targetW + 30, h - targetH + 40, targetW, targetH);
    } else {
      // Bottom cozy armchair illustration matching the PPTX portrait look
      const targetW = 920;
      const targetH = (targetW / bgContent.width) * bgContent.height;
      ctx.globalAlpha = 0.96;
      ctx.drawImage(bgContent, w - targetW + 40, h - targetH + 70, targetW, targetH);
    }
    ctx.restore();
  }
}

function drawLabeledRow(
  ctx: CanvasContextLike,
  opts: {
    label: string;
    value: string;
    x: number;
    y: number;
    maxWidth: number;
    labelSize: number;
    valueSize: number;
    maxLines?: number;
  },
): number {
  const { label, value, x, y, maxWidth, labelSize, valueSize, maxLines = 2 } = opts;
  const cleanVal = (value || "").trim() || "–";

  ctx.save();
  ctx.font = `700 ${labelSize}px ${FONT_BODY}`;
  ctx.fillStyle = NAVY;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const labelText = `${label} `;
  const labelW = ctx.measureText(labelText).width;
  ctx.fillText(labelText, x, y);
  ctx.restore();

  // If value fits nicely beside the label, place it inline; otherwise below
  const remainingW = maxWidth - labelW - 10;
  ctx.save();
  ctx.font = `400 ${valueSize}px ${FONT_BODY}`;
  const singleLineWidth = ctx.measureText(cleanVal).width;
  ctx.restore();

  if (remainingW >= 240 && singleLineWidth <= remainingW && !cleanVal.includes("\n")) {
    ctx.save();
    ctx.font = `400 ${valueSize}px ${FONT_BODY}`;
    ctx.fillStyle = INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const yOffset = Math.max(0, (labelSize - valueSize) * 0.25);
    ctx.fillText(cleanVal, x + labelW + 4, y + yOffset);
    ctx.restore();
    return Math.max(labelSize, valueSize) * 1.35;
  }

  const labelHeight = labelSize * 1.2;
  const valueHeight = drawFittedText(ctx, cleanVal, {
    x,
    y: y + labelHeight + 4,
    maxWidth,
    maxLines,
    fontSize: valueSize,
    minFontSize: Math.round(valueSize * 0.72),
    weight: "400",
    fontFamily: FONT_BODY,
    color: INK,
    lineHeightRatio: 1.25,
  });

  return labelHeight + 4 + valueHeight;
}

function drawSlide1(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  const { width: w, height: h } = getSlideDimensions(aspect);

  // Background bookshelf illustration
  ctx.fillStyle = "#efe3d0";
  ctx.fillRect(0, 0, w, h);
  if (assets.bgSlide1) {
    drawImageCover(ctx, assets.bgSlide1, 0, 0, w, h);
  }

  // Subtle warm readability vignette at bottom
  ctx.save();
  ctx.fillStyle = "rgba(255, 248, 236, 0.22)";
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  if (aspect === "16:9") {
    drawLogo(ctx, assets.logo, w - 250, 42, 200);

    // Left: Cover Frame
    const coverW = 500;
    const coverH = 740;
    const coverX = 120;
    const coverY = (h - coverH) / 2;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = WHITE;
    ctx.fillRect(coverX, coverY, coverW, coverH);
    ctx.restore();

    if (assets.coverImg) {
      drawImageContain(ctx, assets.coverImg, coverX + 12, coverY + 12, coverW - 24, coverH - 24);
    } else {
      ctx.save();
      ctx.fillStyle = "#9ca3af";
      ctx.font = `600 30px ${FONT_BODY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Buchcover", coverX + coverW / 2, coverY + coverH / 2);
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 7;
    ctx.strokeRect(coverX, coverY, coverW, coverH);
    ctx.restore();

    // Right: Navy Banner + Author pill
    const boxX = 700;
    const boxW = w - boxX - 90;
    const boxY = 330;
    const boxH = 340;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = NAVY;
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.strokeRect(boxX + 10, boxY + 10, boxW - 20, boxH - 20);
    ctx.restore();

    const titleH = drawFittedText(ctx, data.buchtitel || "Buchtitel", {
      x: boxX + boxW / 2,
      y: boxY + 48,
      maxWidth: boxW - 80,
      maxLines: 3,
      fontSize: 64,
      minFontSize: 38,
      weight: "700",
      fontFamily: FONT_DISPLAY,
      color: WHITE,
      align: "center",
      lineHeightRatio: 1.18,
    });

    if (data.untertitel?.trim()) {
      drawFittedText(ctx, data.untertitel, {
        x: boxX + boxW / 2,
        y: boxY + 48 + titleH + 18,
        maxWidth: boxW - 90,
        maxLines: 2,
        fontSize: 34,
        minFontSize: 22,
        weight: "400",
        fontFamily: FONT_DISPLAY,
        color: "#F3F4F6",
        align: "center",
        lineHeightRatio: 1.25,
      });
    }

    // Author card below navy box for crisp contrast
    const authorLabel = data.autorName || "Autor";
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    drawRoundedRect(ctx, boxX + 80, boxY + boxH + 34, boxW - 160, 82, 14);
    ctx.fill();
    ctx.restore();

    drawFittedText(ctx, authorLabel, {
      x: boxX + boxW / 2,
      y: boxY + boxH + 54,
      maxWidth: boxW - 200,
      maxLines: 1,
      fontSize: 40,
      minFontSize: 26,
      weight: "700",
      fontFamily: FONT_BODY,
      color: INK,
      align: "center",
    });
    return;
  }

  // 9:16 Portrait layout closely matching the PPTX slide 1
  drawLogo(ctx, assets.logo, w - 280, 56, 230);

  const coverW = 540;
  const coverH = 760;
  const coverX = (w - coverW) / 2;
  const coverY = 300;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = WHITE;
  ctx.fillRect(coverX, coverY, coverW, coverH);
  ctx.restore();

  if (assets.coverImg) {
    drawImageContain(ctx, assets.coverImg, coverX + 12, coverY + 12, coverW - 24, coverH - 24);
  } else {
    ctx.save();
    ctx.fillStyle = "#9ca3af";
    ctx.font = `600 32px ${FONT_BODY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Buchcover", coverX + coverW / 2, coverY + coverH / 2);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 7;
  ctx.strokeRect(coverX, coverY, coverW, coverH);
  ctx.restore();

  // Navy Banner
  const boxX = 85;
  const boxW = w - 170;
  const boxY = 1110;
  const boxH = 340;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = NAVY;
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.restore();

  const titleH = drawFittedText(ctx, data.buchtitel || "Buchtitel", {
    x: w / 2,
    y: boxY + 42,
    maxWidth: boxW - 70,
    maxLines: 3,
    fontSize: 64,
    minFontSize: 38,
    weight: "700",
    fontFamily: FONT_DISPLAY,
    color: WHITE,
    align: "center",
    lineHeightRatio: 1.18,
  });

  if (data.untertitel?.trim()) {
    drawFittedText(ctx, data.untertitel, {
      x: w / 2,
      y: boxY + 42 + titleH + 16,
      maxWidth: boxW - 80,
      maxLines: 2,
      fontSize: 34,
      minFontSize: 22,
      weight: "400",
      fontFamily: FONT_DISPLAY,
      color: "#F3F4F6",
      align: "center",
      lineHeightRatio: 1.24,
    });
  }

  // Author badge below banner
  const authorPillY = boxY + boxH + 34;
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  drawRoundedRect(ctx, 180, authorPillY, w - 360, 86, 16);
  ctx.fill();
  ctx.restore();

  drawFittedText(ctx, data.autorName || "Autor", {
    x: w / 2,
    y: authorPillY + 20,
    maxWidth: w - 400,
    maxLines: 1,
    fontSize: 42,
    minFontSize: 26,
    weight: "700",
    fontFamily: FONT_BODY,
    color: INK,
    align: "center",
  });
}

function drawSlide2(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  const { width: w, height: h } = getSlideDimensions(aspect);
  drawContentBackground(ctx, assets.bgContent, w, h, aspect);

  const isWide = aspect === "16:9";
  drawLogo(ctx, assets.logo, isWide ? w - 250 : w - 280, isWide ? 42 : 56, isWide ? 200 : 230);

  const startX = isWide ? 110 : 90;
  let curY = isWide ? 110 : 260;
  const maxW = isWide ? 1050 : w - 180;

  // Section header accent
  ctx.save();
  ctx.fillStyle = NAVY;
  ctx.font = `700 ${isWide ? 48 : 54}px ${FONT_DISPLAY}`;
  ctx.textBaseline = "top";
  ctx.fillText("Auf einen Blick", startX, curY);
  ctx.fillStyle = GOLD;
  ctx.fillRect(startX, curY + (isWide ? 62 : 70), 160, 6);
  ctx.restore();

  curY += isWide ? 105 : 130;

  const rows: [string, string, number][] = [
    ["Erscheinungsjahr:", data.erscheinungsjahr, 1],
    ["Genre:", data.genre, 2],
    ["Verlag:", data.verlag, 2],
    ["Cover:", data.coverInfo, 2],
    ["Besonderheit:", data.besonderheit, 4],
  ];

  const gap = isWide ? 34 : 44;
  for (const [label, value, maxLines] of rows) {
    const usedH = drawLabeledRow(ctx, {
      label,
      value,
      x: startX,
      y: curY,
      maxWidth: maxW,
      labelSize: isWide ? 34 : 38,
      valueSize: isWide ? 32 : 36,
      maxLines,
    });
    curY += usedH + gap;
  }
}

function drawSlide3(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  const { width: w, height: h } = getSlideDimensions(aspect);
  drawContentBackground(ctx, assets.bgContent, w, h, aspect);

  const isWide = aspect === "16:9";
  drawLogo(ctx, assets.logo, isWide ? w - 250 : w - 280, isWide ? 42 : 56, isWide ? 200 : 230);

  const boxes: [string, string][] = [
    ["Hauptfigur", data.hauptfigur],
    ["Thema", data.thema],
    ["Inhalt", data.inhalt],
    ["Schwerpunkt", data.schwerpunkt],
  ];

  const marginX = isWide ? 90 : 70;
  const gap = isWide ? 32 : 32;
  const gridW = isWide ? 1140 : w - marginX * 2;
  const boxW = (gridW - gap) / 2;
  const boxH = isWide ? 350 : 390;
  const startY = isWide ? 160 : 350;

  // Title
  ctx.save();
  ctx.fillStyle = NAVY;
  ctx.font = `700 ${isWide ? 46 : 52}px ${FONT_DISPLAY}`;
  ctx.textBaseline = "top";
  ctx.fillText("Worum geht’s?", marginX, isWide ? 72 : 230);
  ctx.restore();

  for (let i = 0; i < boxes.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bx = marginX + col * (boxW + gap);
    const by = startY + row * (boxH + gap);

    ctx.save();
    ctx.shadowColor = "rgba(0, 32, 96, 0.08)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
    drawRoundedRect(ctx, bx, by, boxW, boxH, 12);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 6;
    drawRoundedRect(ctx, bx, by, boxW, boxH, 12);
    ctx.stroke();
    ctx.restore();

    // Box heading
    ctx.save();
    ctx.fillStyle = NAVY;
    ctx.font = `700 ${isWide ? 32 : 34}px ${FONT_BODY}`;
    ctx.textBaseline = "top";
    ctx.fillText(boxes[i][0], bx + 28, by + 24);
    ctx.fillStyle = GOLD;
    ctx.fillRect(bx + 28, by + 68, 64, 4);
    ctx.restore();

    drawFittedText(ctx, boxes[i][1] || "–", {
      x: bx + 28,
      y: by + 88,
      maxWidth: boxW - 56,
      maxLines: 6,
      fontSize: isWide ? 28 : 29,
      minFontSize: 20,
      weight: "400",
      fontFamily: FONT_BODY,
      color: INK,
      lineHeightRatio: 1.28,
    });
  }
}

function drawSlide4(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  const { width: w, height: h } = getSlideDimensions(aspect);
  drawContentBackground(ctx, assets.bgContent, w, h, aspect);

  const isWide = aspect === "16:9";
  drawLogo(ctx, assets.logo, isWide ? w - 250 : w - 280, isWide ? 42 : 56, isWide ? 200 : 230);

  const startX = isWide ? 110 : 85;
  const maxW = isWide ? 1050 : w - 170;

  // Navy header block matching PPTX Slide 4
  const headX = startX;
  const headY = isWide ? 95 : 220;
  const headW = isWide ? 680 : 580;
  const headH = isWide ? 130 : 165;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.18)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = NAVY;
  ctx.fillRect(headX, headY, headW, headH);
  ctx.restore();

  drawFittedText(ctx, data.autorHeading || "Der/die Autor/in", {
    x: headX + 34,
    y: headY + (isWide ? 36 : 48),
    maxWidth: headW - 68,
    maxLines: 2,
    fontSize: isWide ? 46 : 50,
    minFontSize: 30,
    weight: "700",
    fontFamily: FONT_DISPLAY,
    color: WHITE,
  });

  let curY = headY + headH + (isWide ? 48 : 56);
  const rows: [string, string, number][] = [
    ["Name:", data.autorDisplayName || data.autorName, 1],
    ["Herkunft:", data.autorHerkunft, 2],
    ["Beruf:", data.autorBeruf, 2],
    ["Schreibstil:", data.autorStil, 2],
    ["Motivation:", data.autorMotivation, 4],
  ];

  const gap = isWide ? 28 : 38;
  for (const [label, value, maxLines] of rows) {
    const usedH = drawLabeledRow(ctx, {
      label,
      value,
      x: startX,
      y: curY,
      maxWidth: maxW,
      labelSize: isWide ? 33 : 37,
      valueSize: isWide ? 31 : 35,
      maxLines,
    });
    curY += usedH + gap;
  }
}

function drawSlide5(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  const { width: w, height: h } = getSlideDimensions(aspect);
  drawContentBackground(ctx, assets.bgContent, w, h, aspect);

  const isWide = aspect === "16:9";
  drawLogo(ctx, assets.logo, isWide ? w - 250 : w - 280, isWide ? 42 : 56, isWide ? 200 : 230);

  const startX = isWide ? 110 : 85;
  const maxW = isWide ? 1050 : w - 170;
  let curY = isWide ? 100 : 250;

  ctx.save();
  ctx.fillStyle = NAVY;
  ctx.font = `700 ${isWide ? 50 : 56}px ${FONT_DISPLAY}`;
  ctx.textBaseline = "top";
  ctx.fillText("Zusammenfassung:", startX, curY);
  ctx.fillStyle = GOLD;
  ctx.fillRect(startX, curY + (isWide ? 66 : 74), 200, 6);
  ctx.restore();

  curY += isWide ? 120 : 145;

  const bullets = (data.zusammenfassung || []).filter((b) => b && b.trim().length > 0);
  const displayBullets = bullets.length > 0 ? bullets : ["Punkt 1", "Punkt 2", "Punkt 3", "Punkt 4"];

  for (const point of displayBullets.slice(0, 4)) {
    // Gold bullet dot
    ctx.save();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(startX + 14, curY + (isWide ? 22 : 24), 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const textH = drawFittedText(ctx, point, {
      x: startX + 44,
      y: curY,
      maxWidth: maxW - 44,
      maxLines: 3,
      fontSize: isWide ? 34 : 38,
      minFontSize: 24,
      weight: "600",
      fontFamily: FONT_BODY,
      color: INK,
      lineHeightRatio: 1.25,
    });
    curY += textH + (isWide ? 32 : 42);
  }

  // Footer CTA matching PPTX Slide 5
  const ctaY = isWide ? h - 135 : Math.min(curY + 40, 1290);
  ctx.save();
  ctx.fillStyle = NAVY;
  drawRoundedRect(ctx, startX, ctaY, isWide ? 620 : 680, 74, 12);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.font = `600 ${isWide ? 34 : 38}px ${FONT_BODY}`;
  ctx.textBaseline = "middle";
  ctx.fillText("Mehr unter Bucharena.org", startX + 30, ctaY + 37);
  ctx.restore();
}

export function drawBuchvideoSlide(
  ctx: CanvasContextLike,
  data: BuchvideoSlideData,
  slideNumber: BuchvideoSlideNumber,
  aspect: BuchvideoAspect,
  assets: SlideImageAssets,
) {
  switch (slideNumber) {
    case 1:
      drawSlide1(ctx, data, aspect, assets);
      break;
    case 2:
      drawSlide2(ctx, data, aspect, assets);
      break;
    case 3:
      drawSlide3(ctx, data, aspect, assets);
      break;
    case 4:
      drawSlide4(ctx, data, aspect, assets);
      break;
    case 5:
      drawSlide5(ctx, data, aspect, assets);
      break;
  }
}
