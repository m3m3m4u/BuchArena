import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";
import {
  SPRECHERVIDEO_SPOKEN_SLIDES,
  SPRECHERVIDEO_SLIDE_TITLES,
  type SprechervideoProjectDTO,
} from "@/lib/sprechervideo-types";

const MARGIN = 44;
const [WIDTH, HEIGHT] = PageSizes.A4;
const TEXT_WIDTH = WIDTH - 2 * MARGIN;
const MAX_TEXT_SIZE = 16;
const MIN_TEXT_SIZE = 10;
const CONTINUED_TEXT_SIZE = 12;
const SECTION_GAP = 10;
const BLUE = rgb(0.03, 0.13, 0.32);
const INK = rgb(0.1, 0.13, 0.18);
const TEAL = rgb(0.05, 0.58, 0.53);
const graphemes = new Intl.Segmenter("de", { granularity: "grapheme" });

function wrapPdfText(text: string, font: PDFFont, size: number) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((paragraph) => {
      const lines: string[] = [];
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        if (!word) continue;
        const withWord = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(withWord, size) <= TEXT_WIDTH) {
          line = withWord;
          continue;
        }
        if (line) {
          lines.push(line);
          if (font.widthOfTextAtSize(word, size) <= TEXT_WIDTH) {
            line = word;
            continue;
          }
        }
        line = "";
        for (const { segment } of graphemes.segment(word)) {
          if (line && font.widthOfTextAtSize(line + segment, size) > TEXT_WIDTH) {
            lines.push(line);
            line = "";
          }
          line += segment;
        }
      }
      return lines.length || line ? [...lines, line].filter(Boolean) : [""];
    });
}

function layoutSections(
  speakerTexts: readonly string[],
  font: PDFFont,
  size: number,
) {
  const lineHeight = Math.ceil(size * 1.35);
  const headingOffset = size + 6;
  const sections = SPRECHERVIDEO_SPOKEN_SLIDES.map((slide) => ({
    heading: `Folie ${slide}: ${SPRECHERVIDEO_SLIDE_TITLES[slide]}`,
    lines: wrapPdfText(speakerTexts[slide - 1] || "–", font, size),
  }));
  const height =
    sections.reduce(
      (total, { lines }) =>
        total + headingOffset + lines.length * lineHeight + SECTION_GAP,
      0,
    ) - SECTION_GAP;
  return { sections, size, lineHeight, headingOffset, height };
}

export async function createSprechervideoSpeakerPdf(
  project: Pick<SprechervideoProjectDTO, "slides" | "speakerTexts">,
) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(
    await readFile(
      path.join(process.cwd(), "public/buchvideo-v6/fonts/Jost-Regular.ttf"),
    ),
    { subset: true },
  );
  const name = project.slides.sprecherName?.trim() || "Sprechervorstellung";
  pdf.setTitle(`Sprechertexte – ${name}`);

  const titleLines = wrapPdfText(name, font, 22).slice(0, 4);
  const titleTop = HEIGHT - MARGIN - 28;
  const contentTop = titleTop - (titleLines.length - 1) * 26 - 38;
  const availableHeight = contentTop - MARGIN;
  let layout = layoutSections(project.speakerTexts, font, MAX_TEXT_SIZE);
  while (layout.height > availableHeight && layout.size > MIN_TEXT_SIZE) {
    layout = layoutSections(project.speakerTexts, font, layout.size - 1);
  }
  if (layout.height > availableHeight) {
    layout = layoutSections(project.speakerTexts, font, CONTINUED_TEXT_SIZE);
  }

  function addPage() {
    const page = pdf.addPage(PageSizes.A4);
    page.drawText("BUCHARENA  /  SPRECHERVORSTELLUNG – SPRECHERTEXTE", {
      x: MARGIN,
      y: HEIGHT - MARGIN,
      font,
      size: 10.5,
      color: BLUE,
    });
    titleLines.forEach((line, index) => {
      page.drawText(line, {
        x: MARGIN,
        y: titleTop - index * 26,
        font,
        size: 22,
        color: BLUE,
      });
    });
    page.drawLine({
      start: { x: MARGIN, y: contentTop + 20 },
      end: { x: WIDTH - MARGIN, y: contentTop + 20 },
      thickness: 0.6,
      color: rgb(0.8, 0.83, 0.88),
    });
    const pageNumber = String(pdf.getPageCount());
    page.drawText(pageNumber, {
      x: WIDTH - MARGIN - font.widthOfTextAtSize(pageNumber, 10),
      y: 23,
      font,
      size: 10,
      color: BLUE,
    });
    return page;
  }

  let page = addPage();
  let headingY = contentTop;
  for (const { heading, lines } of layout.sections) {
    for (let start = 0; start < lines.length; ) {
      let textY = headingY - layout.headingOffset;
      const minimumLines = Math.min(2, lines.length - start);
      if (textY - (minimumLines - 1) * layout.lineHeight < MARGIN) {
        page = addPage();
        headingY = contentTop;
        textY = headingY - layout.headingOffset;
      }
      const end =
        start + Math.max(1, Math.floor((textY - MARGIN) / layout.lineHeight) + 1);
      const pageLines = lines.slice(start, end);
      page.drawRectangle({
        x: MARGIN - 8,
        y: headingY - 1,
        width: 3,
        height: 11,
        color: TEAL,
      });
      page.drawText(start ? `${heading} (Fortsetzung)` : heading, {
        x: MARGIN,
        y: headingY,
        font,
        size: 13.5,
        color: BLUE,
      });
      pageLines.forEach((line, index) => {
        page.drawText(line, {
          x: MARGIN,
          y: textY - index * layout.lineHeight,
          font,
          size: layout.size,
          color: INK,
        });
      });
      start += pageLines.length;
      headingY = textY - pageLines.length * layout.lineHeight - SECTION_GAP;
    }
  }
  return pdf.save();
}
