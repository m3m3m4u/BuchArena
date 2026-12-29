import { z } from "zod";

export const BUILTIN_EXAMPLE_ASSET_PATTERN = /^\/schreibwerkstatt\/beispiel\/[a-z0-9-]+\.(?:png|pdf|mp3|mp4)$/;
export function isBuiltinExampleAssetUrl(value: string): boolean {
  return BUILTIN_EXAMPLE_ASSET_PATTERN.test(value);
}

type Json = z.infer<ReturnType<typeof z.json>>;
const inline = new Set(["text", "hardBreak"]);
const blocks = new Set(["paragraph", "heading", "bulletList", "orderedList", "blockquote", "codeBlock", "horizontalRule", "table", "image"]);
const marks = new Set(["bold", "italic", "underline", "strike", "code", "highlight", "link"]);
const textAligns = new Set(["left", "center", "right", "justify"]);
const imageAligns = new Set(["left", "center", "right"]);
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const internalMediaRegex = /^\/api\/schreibwerkstatt\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const allowedChildren: Record<string, Set<string>> = {
  doc: blocks, paragraph: inline, heading: inline, codeBlock: new Set(["text"]),
  blockquote: blocks, bulletList: new Set(["listItem"]), orderedList: new Set(["listItem"]),
  listItem: blocks, table: new Set(["tableRow"]), tableRow: new Set(["tableCell", "tableHeader"]),
  tableCell: blocks, tableHeader: blocks,
};

function object(value: Json | undefined): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseInternalMediaId(src: string): string | null {
  const match = internalMediaRegex.exec(src);
  return match ? match[1] : null;
}

export function isSafeLinkHref(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol === "mailto:") return true;
    if (url.protocol === "http:" || url.protocol === "https:") {
      return !url.username && !url.password;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeImageSrc(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return false;
  if (parseInternalMediaId(value) !== null || isBuiltinExampleAssetUrl(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isValidImageWidth(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "number") return Number.isInteger(value) && value >= 50 && value <= 2000;
  if (typeof value !== "string") return false;
  if (/^(?:100|[1-9]\d?)%$/.test(value)) return true;
  const pxMatch = /^(\d{2,4})(?:px)?$/.exec(value);
  if (!pxMatch) return false;
  const px = Number(pxMatch[1]);
  return px >= 50 && px <= 2000;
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
          if (mark.type === "highlight") {
            if (mark.attrs !== undefined && (!object(mark.attrs) || Object.keys(mark.attrs).some((key) => key !== "color") || (mark.attrs.color !== undefined && mark.attrs.color !== null))) invalid();
          } else if (mark.type === "link") {
            if (!object(mark.attrs)) { invalid(); continue; }
            const linkAttrs = mark.attrs;
            const linkKeys = new Set(["href", "target", "rel", "class", "title"]);
            if (Object.keys(linkAttrs).some((key) => !linkKeys.has(key))) invalid();
            if (!isSafeLinkHref(linkAttrs.href)) invalid();
            for (const key of ["target", "rel", "class", "title"]) {
              const v = linkAttrs[key];
              if (v !== undefined && v !== null && (typeof v !== "string" || v.length > 200)) invalid();
            }
          } else {
            if (mark.attrs !== undefined && (!object(mark.attrs) || Object.keys(mark.attrs).length > 0)) invalid();
          }
        }
      }
      return;
    }
    if (node.text !== undefined || node.marks !== undefined) invalid();
    if (node.attrs !== undefined) {
      if (!object(node.attrs)) invalid();
      else {
        const attrs = node.attrs;
        const keys =
          type === "paragraph" ? ["textAlign"]
          : type === "heading" ? ["level", "textAlign"]
          : type === "codeBlock" ? ["language"]
          : type === "orderedList" ? ["start", "type"]
          : type === "tableCell" || type === "tableHeader" ? ["colspan", "rowspan", "colwidth", "align"]
          : type === "image" ? ["src", "alt", "title", "width", "height", "align", "mediaId"]
          : [];
        if (Object.keys(attrs).some((key) => !keys.includes(key))) invalid();
        if (type === "paragraph" || type === "heading") {
          if (attrs.textAlign !== undefined && attrs.textAlign !== null && (typeof attrs.textAlign !== "string" || !textAligns.has(attrs.textAlign))) invalid();
        }
        if (type === "heading" && attrs.level !== 1 && attrs.level !== 2 && attrs.level !== 3) invalid();
        if (type === "codeBlock" && attrs.language !== null && attrs.language !== undefined && (typeof attrs.language !== "string" || attrs.language.length > 50)) invalid();
        if (type === "orderedList" && attrs.start !== undefined && (!Number.isSafeInteger(attrs.start) || Number(attrs.start) < 1)) invalid();
        if (type === "orderedList" && attrs.type !== undefined && attrs.type !== null && !["1", "a", "A", "i", "I"].includes(String(attrs.type))) invalid();
        if (type === "tableCell" || type === "tableHeader") {
          if (attrs.align !== undefined && attrs.align !== null && !["left", "center", "right", "justify"].includes(String(attrs.align))) invalid();
          for (const key of ["colspan", "rowspan"]) if (attrs[key] !== undefined && (!Number.isInteger(attrs[key]) || Number(attrs[key]) < 1 || Number(attrs[key]) > 100)) invalid();
          if (attrs.colwidth !== undefined && attrs.colwidth !== null && (!Array.isArray(attrs.colwidth) || attrs.colwidth.some((width) => typeof width !== "number" || !Number.isFinite(width) || width < 0 || width > 10000))) invalid();
        }
        if (type === "image") {
          if (!isSafeImageSrc(attrs.src)) invalid();
          if (attrs.mediaId !== undefined && attrs.mediaId !== null) {
            if (typeof attrs.mediaId !== "string" || !uuidRegex.test(attrs.mediaId) || typeof attrs.src !== "string" || parseInternalMediaId(attrs.src) !== attrs.mediaId) invalid();
          }
          for (const key of ["alt", "title"]) {
            const v = attrs[key];
            if (v !== undefined && v !== null && (typeof v !== "string" || v.length > 1000)) invalid();
          }
          if (!isValidImageWidth(attrs.width)) invalid();
          if (attrs.height !== undefined && attrs.height !== null) {
            const validNum = typeof attrs.height === "number" && Number.isFinite(attrs.height) && attrs.height > 0 && attrs.height <= 10000;
            const validStr = typeof attrs.height === "string" && /^\d{1,5}(?:px)?$/.test(attrs.height);
            if (!validNum && !validStr) invalid();
          }
          if (attrs.align !== undefined && attrs.align !== null && (typeof attrs.align !== "string" || !imageAligns.has(attrs.align))) invalid();
        }
      }
    }
    if (type === "heading" && !object(node.attrs)) invalid();
    if (type === "image" && !object(node.attrs)) invalid();
    if (node.content !== undefined && !Array.isArray(node.content)) { invalid(); return; }
    const children = Array.isArray(node.content) ? node.content : [];
    if (type === "image" && children.length > 0) invalid();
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

export function extractRichTextMediaIds(document: unknown): string[] {
  const ids = new Set<string>();
  function visit(node: unknown, depth: number): void {
    if (!node || typeof node !== "object" || Array.isArray(node) || depth > 20) return;
    const record = node as { type?: unknown; attrs?: unknown; content?: unknown };
    if (record.type === "image" && record.attrs && typeof record.attrs === "object" && !Array.isArray(record.attrs)) {
      const attrs = record.attrs as { mediaId?: unknown; src?: unknown };
      if (typeof attrs.mediaId === "string" && uuidRegex.test(attrs.mediaId)) {
        ids.add(attrs.mediaId);
      } else if (typeof attrs.src === "string") {
        const parsed = parseInternalMediaId(attrs.src);
        if (parsed) ids.add(parsed);
      }
    }
    if (Array.isArray(record.content)) {
      for (const child of record.content) visit(child, depth + 1);
    }
  }
  visit(document, 0);
  return [...ids];
}

export function richTextHasContent(document: unknown): boolean {
  function visit(node: unknown, depth: number): boolean {
    if (!node || typeof node !== "object" || Array.isArray(node) || depth > 20) return false;
    const record = node as { type?: unknown; text?: unknown; content?: unknown };
    if (record.type === "image") return true;
    if (typeof record.text === "string" && Boolean(record.text.trim())) return true;
    return Array.isArray(record.content) && record.content.some((child) => visit(child, depth + 1));
  }
  return visit(document, 0);
}

export function textToDocument(text: string): RichTextDocument {
  const paragraphs = text.split(/\r?\n\s*\r?\n/).filter((paragraph) => paragraph.length > 0);
  return richTextDocumentSchema.parse({ type: "doc", content: paragraphs.length ? paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) : [{ type: "paragraph" }] });
}
