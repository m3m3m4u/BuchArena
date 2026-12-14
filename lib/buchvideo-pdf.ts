import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";
import { BUCHVIDEO_SPOKEN_SLIDES, SLIDE_TITLES, type BuchvideoProjectDTO } from "@/lib/buchvideo-types";

const MARGIN = 44;
const [WIDTH, HEIGHT] = PageSizes.A4;
const TEXT_WIDTH = WIDTH - 2 * MARGIN;
const MAX_TEXT_SIZE = 18;
const MIN_TEXT_SIZE = 12;
const CONTINUED_TEXT_SIZE = 15;
const SECTION_GAP = 10;
const BLUE = rgb(0.03, 0.13, 0.32);
const INK = rgb(0.10, 0.13, 0.18);
const GOLD = rgb(0.96, 0.65, 0.01);
const graphemes = new Intl.Segmenter("de", { granularity: "grapheme" });

function wrapPdfText(text: string, font: PDFFont, size: number) {
  return text.replace(/\r\n?/g, "\n").split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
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
    return [...lines, line];
  });
}

function layoutSpeakerTexts(speakerTexts: readonly string[], font: PDFFont, size: number) {
  const lineHeight = Math.ceil(size * 1.35);
  const headingOffset = size + 7;
  const sections = BUCHVIDEO_SPOKEN_SLIDES.map((slide) => ({
    heading: `Folie ${slide}: ${SLIDE_TITLES[slide]}`,
    lines: wrapPdfText(speakerTexts[slide - 1] || "", font, size),
  }));
  const height = sections.reduce((total, { lines }) => (
    total + headingOffset + lines.length * lineHeight + SECTION_GAP
  ), 0) - lineHeight - SECTION_GAP;
  return { sections, size, lineHeight, headingOffset, height };
}

export async function createBuchvideoSpeakerPdf(project: Pick<BuchvideoProjectDTO, "slides" | "speakerTexts">) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(path.join(process.cwd(), "public/buchvideo-v6/fonts/Jost-Regular.ttf")), { subset: true });
  const title = project.slides.buchtitel;
  pdf.setTitle(`Sprechertexte – ${title}`);

  const titleLines = wrapPdfText(title, font, 23).slice(0, 6);
  const titleTop = HEIGHT - MARGIN - 29;
  const contentTop = titleTop - (titleLines.length - 1) * 28 - 39;
  const availableHeight = contentTop - MARGIN;
  let layout = layoutSpeakerTexts(project.speakerTexts, font, MAX_TEXT_SIZE);
  while (layout.height > availableHeight && layout.size > MIN_TEXT_SIZE) {
    layout = layoutSpeakerTexts(project.speakerTexts, font, layout.size - 1);
  }
  if (layout.height > availableHeight) {
    layout = layoutSpeakerTexts(project.speakerTexts, font, CONTINUED_TEXT_SIZE);
  }

  function addPage() {
    const page = pdf.addPage(PageSizes.A4);
    page.drawText("BUCHARENA  /  SPRECHERTEXTE", { x: MARGIN, y: HEIGHT - MARGIN, font, size: 11, color: BLUE });
    titleLines.forEach((line, index) => {
      page.drawText(line, { x: MARGIN, y: titleTop - index * 28, font, size: 23, color: BLUE });
    });
    page.drawLine({
      start: { x: MARGIN, y: contentTop + 21 }, end: { x: WIDTH - MARGIN, y: contentTop + 21 },
      thickness: 0.6, color: rgb(0.80, 0.83, 0.88),
    });
    const pageNumber = String(pdf.getPageCount());
    page.drawText(pageNumber, {
      x: WIDTH - MARGIN - font.widthOfTextAtSize(pageNumber, 10), y: 23, font, size: 10, color: BLUE,
    });
    return page;
  }

  let page = addPage();
  let headingY = contentTop;
  for (const { heading, lines } of layout.sections) {
    for (let start = 0; start < lines.length;) {
      let textY = headingY - layout.headingOffset;
      const minimumLines = Math.min(2, lines.length - start);
      if (textY - (minimumLines - 1) * layout.lineHeight < MARGIN) {
        page = addPage();
        headingY = contentTop;
        textY = headingY - layout.headingOffset;
      }
      const end = start + Math.floor((textY - MARGIN) / layout.lineHeight) + 1;
      const pageLines = lines.slice(start, end);
      page.drawRectangle({ x: MARGIN - 8, y: headingY - 1, width: 3, height: 12, color: GOLD });
      page.drawText(start ? `${heading} (Fortsetzung)` : heading, {
        x: MARGIN, y: headingY, font, size: 15, color: BLUE,
      });
      pageLines.forEach((line, index) => {
        page.drawText(line, { x: MARGIN, y: textY - index * layout.lineHeight, font, size: layout.size, color: INK });
      });
      start += pageLines.length;
      headingY = textY - pageLines.length * layout.lineHeight - SECTION_GAP;
    }
  }
  return pdf.save();
}
