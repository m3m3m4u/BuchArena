export const MAX_FORMULA_LENGTH = 4000;
export type LatexPart = { type: "text"; text: string } | { type: "math"; latex: string; display: boolean; source: string };

function escaped(text: string, position: number) {
  let slashes = 0;
  while (position > 0 && text[--position] === "\\") slashes++;
  return slashes % 2 === 1;
}

/** Delimiters stay in stored text. Only the display interprets math; code stays literal. */
export function splitLatex(text: string): LatexPart[] {
  const parts: LatexPart[] = [];
  const missingClosers = new Set<string>();
  let start = 0; let position = 0; let formulas = 0;
  while (position < text.length && formulas < 128) {
    if (text[position] === "\\" && ["\\", "$", "`"].includes(text[position + 1])) { position += 2; continue; }
    if (text[position] === "`") {
      const fence = text.startsWith("```", position) ? "```" : "`";
      const end = text.indexOf(fence, position + fence.length);
      position = end < 0 ? text.length : end + fence.length;
      continue;
    }
    const open = text.startsWith("\\(", position) ? "\\(" : text.startsWith("\\[", position) ? "\\[" : text.startsWith("$$", position) ? "$$" : text[position] === "$" ? "$" : null;
    if (!open) { position++; continue; }
    const close = open === "\\(" ? "\\)" : open === "\\[" ? "\\]" : open;
    if (missingClosers.has(close)) { position += open.length; continue; }
    const contentStart = position + open.length;
    if (open === "$" && /\s/.test(text[contentStart] ?? " ")) { position++; continue; }
    let end = text.indexOf(close, contentStart);
    while (end >= 0 && (escaped(text, end) || (open === "$" && (/\s/.test(text[end - 1]) || /[0-9]/.test(text[end + 1] ?? ""))))) end = text.indexOf(close, end + close.length);
    if (end < 0) missingClosers.add(close);
    const latex = end < 0 ? "" : text.slice(contentStart, end);
    if (end < 0 || !latex.trim() || (open === "$" && /[\r\n]/.test(latex))) { position += open.length; continue; }
    if (position > start) parts.push({ type: "text", text: text.slice(start, position) });
    const source = text.slice(position, end + close.length);
    parts.push({ type: "math", latex, display: open === "$$" || open === "\\[", source });
    position = end + close.length; start = position; formulas++;
  }
  if (start < text.length) parts.push({ type: "text", text: text.slice(start) });
  return parts;
}

export function formulaSource(latex: string, display: boolean) {
  return display ? `\\[${latex}\\]` : `\\(${latex}\\)`;
}
