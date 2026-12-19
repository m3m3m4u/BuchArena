import { splitLatex, type LatexPart } from "./latex";
import type { RichTextDocument } from "./rich-text";

type Json = RichTextDocument["content"][number];
type InlinePiece = { node: { [key: string]: Json }; text: string };
export type RichTextLatexPart = { type: "node"; node: Json } | Extract<LatexPart, { type: "math" }>;

function inlineText(node: Json): InlinePiece | null {
  if (!node || typeof node !== "object" || Array.isArray(node)) return null;
  if (node.type === "hardBreak") return { node, text: "\n" };
  if (node.type !== "text" || typeof node.text !== "string" || !node.text.length) return null;
  if (Array.isArray(node.marks) && node.marks.some(mark => mark && typeof mark === "object" && !Array.isArray(mark) && mark.type === "code")) return null;
  return { node, text: node.text };
}

/** Parse a whole inline run, since formatting and imports can split a formula into many nodes. */
export function splitRichTextLatex(nodes: readonly Json[]): RichTextLatexPart[] {
  const output: RichTextLatexPart[] = [];
  let run: InlinePiece[] = [];
  function flush() {
    if (!run.length) return;
    const parts = splitLatex(run.map(piece => piece.text).join(""));
    let index = 0, offset = 0;
    for (const part of parts) {
      if (part.type === "math") output.push(part);
      let remaining = part.type === "math" ? part.source.length : part.text.length;
      while (remaining > 0) {
        const piece = run[index];
        const length = Math.min(remaining, piece.text.length - offset);
        if (part.type === "text") {
          // Keep the original marks, hard breaks and text outside each formula.
          const node = piece.node.type === "text" ? { ...piece.node, text: piece.text.slice(offset, offset + length) } : piece.node;
          output.push({ type: "node", node });
        }
        remaining -= length; offset += length;
        if (offset === piece.text.length) { index++; offset = 0; }
      }
    }
    run = [];
  }
  for (const node of nodes) {
    const piece = inlineText(node);
    if (piece) run.push(piece);
    else { flush(); output.push({ type: "node", node }); }
  }
  flush();
  return output;
}
