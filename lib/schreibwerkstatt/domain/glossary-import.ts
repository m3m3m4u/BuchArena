import type { LocalDraft } from "./local-draft";

export const GLOSSARY_MAX_ENTRIES = 200;
export const GLOSSARY_TERM_MAX_LENGTH = 120;
export const GLOSSARY_DEFINITION_MAX_LENGTH = 4000;

export type ParsedGlossaryEntry = {
  term: string;
  definition: string;
  lineNumber: number;
};

export type InvalidGlossaryLine = {
  lineNumber: number;
  text: string;
  reason: "missing_separator" | "term_too_long" | "definition_too_long";
};

export type GlossaryImportPreview = {
  entries: ParsedGlossaryEntry[];
  invalidLines: InvalidGlossaryLine[];
  duplicateCountInInput: number;
};

const HEADER_PATTERN =
  /^(?:begriff|term)\s*[:;\t\-–—]\s*(?:erklärung|erklaerung|definition|beschreibung)$/i;
const LEADING_MARKER_PATTERN = /^(?:[-*•]\s+|\d+[.)]\s+)/;

function splitEntryLine(line: string): [string, string] | null {
  const separators: readonly string[] = ["\t", ":", ";", " – ", " — ", " - "];
  for (const sep of separators) {
    const idx = line.indexOf(sep);
    if (idx <= 0) continue;
    const term = line.slice(0, idx).trim();
    const definition = line.slice(idx + sep.length).trim();
    if (term && definition) return [term, definition];
  }
  return null;
}

/**
 * Parse pasted glossary lines into validated term/definition pairs.
 * Primary format: `Begriff: Erklärung` (also supports Tab, `;`, and spaced dashes).
 */
export function parseGlossaryText(input: string): GlossaryImportPreview {
  const lines = input.split(/\r?\n/);
  const byKey = new Map<string, ParsedGlossaryEntry>();
  const invalidLines: InvalidGlossaryLine[] = [];
  let duplicateCountInInput = 0;
  let seenFirstNonEmpty = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const raw = lines[i].trim();
    if (!raw) continue;

    if (!seenFirstNonEmpty) {
      seenFirstNonEmpty = true;
      if (HEADER_PATTERN.test(raw)) continue;
    }

    const cleaned = raw.replace(LEADING_MARKER_PATTERN, "").trim();
    const pair = splitEntryLine(cleaned);
    if (!pair) {
      invalidLines.push({ lineNumber, text: raw, reason: "missing_separator" });
      continue;
    }

    const [term, definition] = pair;
    if (term.length > GLOSSARY_TERM_MAX_LENGTH) {
      invalidLines.push({ lineNumber, text: raw, reason: "term_too_long" });
      continue;
    }
    if (definition.length > GLOSSARY_DEFINITION_MAX_LENGTH) {
      invalidLines.push({ lineNumber, text: raw, reason: "definition_too_long" });
      continue;
    }

    const key = term.toLocaleLowerCase("de");
    if (byKey.has(key)) duplicateCountInInput++;
    byKey.set(key, { term, definition, lineNumber });
  }

  return {
    entries: Array.from(byKey.values()),
    invalidLines,
    duplicateCountInInput,
  };
}

export type GlossaryMergeResult = {
  next: LocalDraft["glossary"];
  added: number;
  updated: number;
  skippedExisting: number;
  overflow: number;
};

/**
 * Merge parsed glossary entries into an existing course glossary while enforcing deduplication and max entry count.
 */
export function mergeGlossaryEntries(
  existing: LocalDraft["glossary"],
  incoming: readonly ParsedGlossaryEntry[],
  options: {
    overwriteExisting: boolean;
    maxEntries?: number;
    createId: () => string;
  },
): GlossaryMergeResult {
  const maxEntries = options.maxEntries ?? GLOSSARY_MAX_ENTRIES;
  const next: LocalDraft["glossary"] = existing.map((item) => ({ ...item }));
  const indexByKey = new Map<string, number>();

  for (let i = 0; i < next.length; i++) {
    const key = next[i].term.trim().toLocaleLowerCase("de");
    if (key && !indexByKey.has(key)) indexByKey.set(key, i);
  }

  let added = 0;
  let updated = 0;
  let skippedExisting = 0;

  for (const entry of incoming) {
    const key = entry.term.trim().toLocaleLowerCase("de");
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      if (options.overwriteExisting) {
        next[existingIndex] = {
          ...next[existingIndex],
          term: entry.term,
          definition: entry.definition,
        };
        updated++;
      } else {
        skippedExisting++;
      }
    } else {
      indexByKey.set(key, next.length);
      next.push({
        id: options.createId(),
        term: entry.term,
        definition: entry.definition,
      });
      added++;
    }
  }

  const overflow = Math.max(0, next.length - maxEntries);
  return {
    next: overflow > 0 ? next.slice(0, maxEntries) : next,
    added,
    updated,
    skippedExisting,
    overflow,
  };
}
