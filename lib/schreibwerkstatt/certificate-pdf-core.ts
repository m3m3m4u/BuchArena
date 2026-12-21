import {
  PDFDocument, PDFName, PDFString, StandardFonts, rgb, type PDFFont,
  clip, drawEllipsePath, endPath, popGraphicsState, pushGraphicsState,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Certificate } from "./domain/certificate";
import type { Dictionary } from "./i18n/dictionary";

function lines(text: string, font: PDFFont, size: number, width: number): string[] {
  const result: string[] = [];
  let line = "";
  for (const word of text.replace(/[\r\n\u0000-\u001f]/g, " ").trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line) result.push(line);
    line = "";
    for (const char of word) {
      if (line && font.widthOfTextAtSize(line + char, size) > width) {
        result.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) result.push(line);
  return result;
}

export async function certificatePdf(
  certificate: Certificate,
  baseUrl: string,
  labels: Dictionary["certificates"],
  options: { sample?: boolean } = {},
) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = await document.embedFont(
    await readFile(join(process.cwd(), "assets/schreibwerkstatt/fonts/NotoSans-Regular.ttf")),
    { subset: true },
  );
  const headingFont = await document.embedFont(StandardFonts.TimesRoman);
  const page = document.addPage([595.28, 841.89]);
  const width = page.getWidth();
  const contentWidth = 420;
  const navy = rgb(0.1, 0.1, 0.18);
  const gold = rgb(0.78, 0.59, 0.12);
  const muted = rgb(0.38, 0.39, 0.43);

  function centered(text: string, y: number, size: number, textFont = font, color = navy) {
    page.drawText(text, {
      x: (width - textFont.widthOfTextAtSize(text, size)) / 2,
      y,
      font: textFont,
      size,
      color,
    });
  }

  for (const [inset, borderWidth] of [[25, 2], [31, 0.65]]) {
    page.drawRectangle({
      x: inset, y: inset, width: width - 2 * inset, height: page.getHeight() - 2 * inset,
      borderColor: gold, borderWidth,
    });
  }
  const logo = await document.embedPng(await readFile(join(process.cwd(), "public/logo.png")));
  // Clip the square image to the circular BuchArena mark.
  page.pushOperators(
    pushGraphicsState(),
    ...drawEllipsePath({ x: width / 2, y: 749, xScale: 34, yScale: 34 }),
    clip(), endPath(),
  );
  page.drawImage(logo, { x: width / 2 - 36, y: 713, width: 72, height: 72 });
  page.pushOperators(popGraphicsState());
  centered("SCHREIBWERKSTATT", 695, 10);

  let titleFont: PDFFont = headingFont;
  try {
    headingFont.encodeText(labels.title);
  } catch {
    titleFont = font;
  }
  centered(labels.title, 650, 32, titleFont);
  page.drawRectangle({ x: (width - 52) / 2, y: 630, width: 52, height: 2, color: gold });

  const blocks: [string, number, number][] = [
    [labels.pdfAwardedTo, 10, 15],
    [certificate.participantName, 29, 28],
    [labels.pdfCourse, 10, 13],
    [certificate.courseTitle, 21, 25],
    [(certificate.allQuestionsVerified || options.sample ? labels.pdfCompleted : labels.pdfCourseScope).replace("{lessons}", String(certificate.lessonCount)).replace("{questions}", String(certificate.questionCount)), 10, 22],
    [`${labels.by}: ${certificate.creatorName}`, 10, 0],
  ];
  let scale = 1;
  const height = () =>
    blocks.reduce(
      (sum, [text, size, gap]) => sum + lines(text, font, size * scale, contentWidth).length * size * scale * 1.45 + gap * scale,
      0,
    );
  while (height() > 335 && scale > 0.5) scale -= 0.025;
  let y = 595;
  for (const [text, size, gap] of blocks) {
    for (const line of lines(text, font, size * scale, contentWidth)) {
      centered(line, y, size * scale);
      y -= size * scale * 1.45;
    }
    y -= gap * scale;
  }
  centered(labels.date, 232, 9, font, muted);
  centered(certificate.issuedAt.toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" }), 210, 12);
  centered(`${labels.version}: ${certificate.publicationVersion}`, 188, 9, font, muted);
  page.drawLine({ start: { x: 110, y: 165 }, end: { x: width - 110, y: 165 }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) });

  const url = `${baseUrl}/schreibwerkstatt/nachweis/${certificate.token}`;
  if (options.sample) {
    centered("MUSTER · NICHT GÜLTIG", 790, 8, font, muted);
    centered("Beispiel mit fiktiven Angaben. Kein ausgestellter Abschlussnachweis.", 130, 8, font, muted);
    centered("Ein echter Nachweis enthält hier einen anklickbaren Prüf-Link.", 111, 8, font, muted);
  } else {
    centered(labels.verify, 130, 9);
    centered(url, 111, Math.min(8, contentWidth / Math.max(1, font.widthOfTextAtSize(url, 1))), font, muted);
    const link = document.context.register(
      document.context.obj({
        Type: PDFName.of("Annot"),
        Subtype: PDFName.of("Link"),
        Rect: [(width - contentWidth) / 2, 106, (width + contentWidth) / 2, 144],
        Border: [0, 0, 0],
        A: { S: PDFName.of("URI"), URI: PDFString.of(url) },
      }),
    );
    page.node.addAnnot(link);
  }
  document.setTitle(`${labels.title} – ${certificate.courseTitle}`);
  document.setAuthor("BuchArena Schreibwerkstatt");
  document.setCreationDate(certificate.issuedAt);
  return document.save();
}
