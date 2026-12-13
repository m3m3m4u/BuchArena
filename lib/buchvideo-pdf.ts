import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";
import { BUCHVIDEO_SPOKEN_SLIDES, SLIDE_TITLES, type BuchvideoProjectDTO } from "@/lib/buchvideo-types";

const MARGIN = 58;
const [WIDTH, HEIGHT] = PageSizes.A4;
const BLUE = rgb(0.03, 0.13, 0.32);
const INK = rgb(0.10, 0.13, 0.18);
const graphemes = new Intl.Segmenter("de", { granularity: "grapheme" });

function wrapPdfText(text: string, font: PDFFont, size: number) {
  const width = WIDTH - 2 * MARGIN;
  return text.replace(/\r\n?/g, "\n").split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const withWord = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(withWord, size) <= width) {
        line = withWord;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const { segment } of graphemes.segment(word)) {
        if (font.widthOfTextAtSize(line + segment, size) > width && line) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    return [...lines, line];
  });
}

export async function createBuchvideoSpeakerPdf(project: Pick<BuchvideoProjectDTO, "slides" | "speakerTexts">) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(path.join(process.cwd(), "public/buchvideo-v6/fonts/Jost-Regular.ttf")), { subset: true });
  const title = project.slides.buchtitel;
  pdf.setTitle(`Sprechertexte – ${title}`);

  for (const slide of BUCHVIDEO_SPOKEN_SLIDES) {
    const titleLines = wrapPdfText(title, font, 23).slice(0, 6);
    const lines = wrapPdfText(project.speakerTexts[slide - 1] || "", font, 18);
    const contentTop = HEIGHT - MARGIN - 65 - titleLines.length * 29;
    const linesPerPage = Math.floor((contentTop - MARGIN - 30) / 27);
    for (let start = 0; start < lines.length; start += linesPerPage) {
      const page = pdf.addPage(PageSizes.A4);
      page.drawText("BUCHARENA  /  SPRECHERTEXTE", { x: MARGIN, y: HEIGHT - MARGIN, font, size: 12, color: BLUE });
      titleLines.forEach((line, index) => {
        page.drawText(line, { x: MARGIN, y: HEIGHT - MARGIN - 32 - index * 29, font, size: 23, color: BLUE });
      });
      page.drawText(`Folie ${slide}: ${SLIDE_TITLES[slide]}${start ? " (Fortsetzung)" : ""}`, {
        x: MARGIN, y: contentTop + 40, font, size: 16, color: BLUE,
      });
      page.drawRectangle({ x: MARGIN, y: contentTop + 25, width: 52, height: 3, color: rgb(0.96, 0.65, 0.01) });
      lines.slice(start, start + linesPerPage).forEach((line, index) => {
        page.drawText(line, { x: MARGIN, y: contentTop - index * 27, font, size: 18, color: INK });
      });
      page.drawText(String(pdf.getPageCount()), { x: WIDTH - MARGIN - 12, y: 33, font, size: 11, color: BLUE });
    }
  }
  return pdf.save();
}
