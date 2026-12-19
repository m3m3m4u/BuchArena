import { parseLocalDraft, type LocalDraft } from "./local-draft";
import { DRAFT_MAX_BYTES } from "./draft-limits";

/** JSONC comments are accepted only at the file import boundary. */
export function parseCourseImport(source: string): LocalDraft | null {
  if (new TextEncoder().encode(source).byteLength > DRAFT_MAX_BYTES) return null;
  const parts: string[] = [];
  let start = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  let inString = false;
  for (let index = start; index < source.length; index++) {
    const char = source[index];
    if (inString) {
      if (char === "\\") index++;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; continue; }
    if (char !== "/") continue;
    const next = source[index + 1];
    if (next !== "/" && next !== "*") continue;
    parts.push(source.slice(start, index), " ");
    if (next === "/") {
      index += 2;
      while (index < source.length && source[index] !== "\n" && source[index] !== "\r") index++;
      start = index;
    } else {
      const end = source.indexOf("*/", index + 2);
      if (end === -1) return null;
      index = end + 1;
      start = index + 1;
    }
  }
  parts.push(source.slice(start));
  return parseLocalDraft(parts.join(""));
}
