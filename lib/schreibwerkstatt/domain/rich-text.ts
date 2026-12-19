import { z } from "zod";

type Json = z.infer<ReturnType<typeof z.json>>;
const inline = new Set(["text", "hardBreak"]);
const blocks = new Set(["paragraph", "heading", "bulletList", "orderedList", "blockquote", "codeBlock", "horizontalRule", "table"]);
const marks = new Set(["bold", "italic", "underline", "strike", "code", "highlight"]);
const allowedChildren: Record<string, Set<string>> = {
  doc: blocks, paragraph: inline, heading: inline, codeBlock: new Set(["text"]),
  blockquote: blocks, bulletList: new Set(["listItem"]), orderedList: new Set(["listItem"]),
  listItem: blocks, table: new Set(["tableRow"]), tableRow: new Set(["tableCell", "tableHeader"]),
  tableCell: blocks, tableHeader: blocks,
};

function object(value: Json | undefined): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Validates the document format supported by both the editor and the safe renderer. */
export const richTextDocumentSchema = z.object({ type: z.literal("doc"), content: z.array(z.json()).min(1) }).superRefine((document, context) => {
  let nodes = 0;
  let textLength = 0;
  function invalid() { context.addIssue({ code: "custom", message: "invalid_rich_text" }); }
  function visit(node: Json, parent: string, depth: number): void {
    if (++nodes > 5000 || depth > 20) { invalid(); return; }
    if (!object(node) || typeof node.type !== "string" || !allowedChildren[parent]?.has(node.type)) { invalid(); return; }
    const type = node.type;
    if (Object.keys(node).some((key) => !["type", "content", "attrs", "text", "marks"].includes(key))) invalid();
    if (type === "text") {
      if (typeof node.text !== "string" || node.text.length === 0 || node.content !== undefined || node.attrs !== undefined) { invalid(); return; }
      textLength += node.text.length;
      if (node.marks !== undefined) {
        if (!Array.isArray(node.marks)) invalid();
        else for (const mark of node.marks) {
          if (!object(mark) || typeof mark.type !== "string" || !marks.has(mark.type) || Object.keys(mark).some((key) => key !== "type" && key !== "attrs")) { invalid(); continue; }
          if (mark.attrs !== undefined && (!object(mark.attrs) || Object.keys(mark.attrs).some((key) => key !== "color") || (mark.attrs.color !== undefined && mark.attrs.color !== null))) invalid();
        }
      }
      return;
    }
    if (node.text !== undefined || node.marks !== undefined) invalid();
    if (node.attrs !== undefined) {
      if (!object(node.attrs)) invalid();
      else {
        const attrs = node.attrs;
        const keys = type === "heading" ? ["level"] : type === "codeBlock" ? ["language"] : type === "orderedList" ? ["start", "type"] : type === "tableCell" || type === "tableHeader" ? ["colspan", "rowspan", "colwidth", "align"] : [];
        if (Object.keys(attrs).some((key) => !keys.includes(key))) invalid();
        if (type === "heading" && attrs.level !== 2 && attrs.level !== 3) invalid();
        if (type === "codeBlock" && attrs.language !== null && attrs.language !== undefined && (typeof attrs.language !== "string" || attrs.language.length > 50)) invalid();
        if (type === "orderedList" && attrs.start !== undefined && (!Number.isSafeInteger(attrs.start) || Number(attrs.start) < 1)) invalid();
        if (type === "orderedList" && attrs.type !== undefined && attrs.type !== null && !["1", "a", "A", "i", "I"].includes(String(attrs.type))) invalid();
        if (type === "tableCell" || type === "tableHeader") {
          if (attrs.align !== undefined && attrs.align !== null && !["left", "center", "right", "justify"].includes(String(attrs.align))) invalid();
          for (const key of ["colspan", "rowspan"]) if (attrs[key] !== undefined && (!Number.isInteger(attrs[key]) || Number(attrs[key]) < 1 || Number(attrs[key]) > 100)) invalid();
          if (attrs.colwidth !== undefined && attrs.colwidth !== null && (!Array.isArray(attrs.colwidth) || attrs.colwidth.some((width) => typeof width !== "number" || !Number.isFinite(width) || width < 0 || width > 10000))) invalid();
        }
      }
    }
    if (type === "heading" && !object(node.attrs)) invalid();
    if (node.content !== undefined && !Array.isArray(node.content)) { invalid(); return; }
    const children = Array.isArray(node.content) ? node.content : [];
    if (["bulletList", "orderedList", "listItem", "table", "tableRow", "tableCell", "tableHeader", "blockquote"].includes(type) && children.length === 0) invalid();
    if (type === "listItem" && (!object(children[0]) || children[0].type !== "paragraph")) invalid();
    for (const child of children.slice(0, 5001)) visit(child, type, depth + 1);
    if (children.length > 5000) invalid();
  }
  for (const node of document.content.slice(0, 5001)) visit(node, "doc", 1);
  if (document.content.length > 5000 || textLength > 100000) invalid();
});

export type RichTextDocument = z.infer<typeof richTextDocumentSchema>;
export const emptyDocument: RichTextDocument = { type: "doc", content: [{ type: "paragraph" }] };

export function textToDocument(text: string): RichTextDocument {
  const paragraphs = text.split(/\r?\n\s*\r?\n/).filter((paragraph) => paragraph.length > 0);
  return richTextDocumentSchema.parse({ type: "doc", content: paragraphs.length ? paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) : [{ type: "paragraph" }] });
}
