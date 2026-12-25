export type ReelSlideNumber = 1 | 2 | 3;

export const REEL_GESCHLECHT_OPTIONS = [
  "Autorin",
  "Autor",
  "Autoren",
] as const;

export type ReelGeschlechtOption = (typeof REEL_GESCHLECHT_OPTIONS)[number];

export const REEL_SLIDE_TITLES: Record<ReelSlideNumber, string> = {
  1: "Allgemeine Infos",
  2: "Worum geht's?",
  3: "Über Autor/in",
};

export const REEL_TEXT_LIMITS = {
  buchtitel: 75,
  untertitel: 90,
  autorName: 60,
  geschlecht: 40,
  erscheinungsjahr: 15,
  genre: 70,
  verlag: 55,
  coverDesign: 55,
  hintergrund: 85,
  thema: 95,
  hauptfigur: 95,
  inhalte: 130,
  autorHerkunft: 65,
  autorBeruf: 75,
  autorStil: 120,
  beschreibung: 2000,
  instagram: 100,
  notiz: 2000,
} as const;

export const REEL_USAGE_NOTICE =
  "Nutzungsbedingung: bucharena.org in der Beschreibung erwähnen und verlinken.";

export interface ReelSlideData {
  // Slide 1
  buchtitel: string;
  untertitel: string;
  autorName: string;
  geschlecht: string;
  erscheinungsjahr: string;
  genre: string;
  verlag: string;
  coverDesign: string;
  hintergrund: string;
  coverImg?: string;

  // Slide 2
  thema: string;
  hauptfigur: string;
  inhalte: string;

  // Slide 3
  autorHerkunft: string;
  autorBeruf: string;
  autorStil: string;
  autorImg?: string;
}

export type ReelVideoStatus = "rendering" | "ready" | "failed" | "outdated";

export interface ReelRenderedVideoDTO {
  status: ReelVideoStatus;
  storageKey?: string;
  fileName?: string;
  sizeBytes?: number;
  durationSec?: number;
  musikTrackId?: string | null;
  contentHash?: string;
  error?: string;
  renderedAt?: string;
}

export function createEmptyReelSlideData(): ReelSlideData {
  return {
    buchtitel: "",
    untertitel: "",
    autorName: "",
    geschlecht: "Autorin",
    erscheinungsjahr: new Date().getFullYear().toString(),
    genre: "",
    verlag: "",
    coverDesign: "",
    hintergrund: "",
    coverImg: undefined,
    thema: "",
    hauptfigur: "",
    inhalte: "",
    autorHerkunft: "",
    autorBeruf: "",
    autorStil: "",
    autorImg: undefined,
  };
}

/**
 * Returns the normalized author designation label (defaults to "Autorin").
 */
export function getReelAuthorLabel(geschlecht?: string | null): string {
  const clean = (geschlecht ?? "").trim();
  return clean || "Autorin";
}

/**
 * Returns the grammatically accurate heading for Slide 3.
 */
export function getReelAuthorSlideHeading(geschlecht?: string | null): string {
  const label = getReelAuthorLabel(geschlecht);
  const lower = label.toLowerCase();

  if (lower === "autorin") return "Über die Autorin";
  if (lower === "autor") return "Über den Autor";
  if (lower === "autoren") return "Über die Autoren";
  if (lower === "autorinnen") return "Über die Autorinnen";
  if (
    lower === "autorinnen & autoren" ||
    lower === "autorinnen und autoren" ||
    lower === "autoren & autorinnen" ||
    lower === "autoren und autorinnen"
  ) {
    return "Über die Autorinnen und Autoren";
  }
  if (lower === "autor/in" || lower === "autor*in" || lower === "autor:in") {
    return `Über ${label}`;
  }
  if (lower.endsWith("innen")) return `Über die ${label}`;
  if (lower.endsWith("in")) return `Über die ${label}`;
  if (lower.endsWith("er")) return `Über den ${label}`;
  return `Über ${label}`;
}

/**
 * Returns the cover design credit line shown vertically beside the cover on Slide 1.
 */
export function getReelCoverCreditLine(data: {
  geschlecht?: string | null;
  autorName?: string | null;
  coverDesign?: string | null;
}): string {
  const coverDesign = (data.coverDesign ?? "").trim();
  if (coverDesign) return `Coverdesign: ${coverDesign}`;
  const label = getReelAuthorLabel(data.geschlecht);
  const author = (data.autorName ?? "").trim() || "Unbekannt";
  return `${label} & Coverdesign: ${author}`;
}

/**
 * Lightweight deterministic hash (dual 32-bit FNV-1a) for checking whether a rendered
 * Reel MP4 matches the current slide data and selected music track.
 */
export function computeReelContentHash(
  data: Partial<ReelSlideData>,
  musikTrackId?: string | null,
): string {
  const imgFingerprint = (img?: string | null) => {
    if (!img) return "";
    const len = img.length;
    const head = img.slice(0, 64);
    const tail = len > 64 ? img.slice(-64) : "";
    return `${len}:${head}:${tail}`;
  };

  const parts = [
    "v2",
    (data.buchtitel ?? "").trim(),
    (data.untertitel ?? "").trim(),
    (data.autorName ?? "").trim(),
    getReelAuthorLabel(data.geschlecht),
    (data.erscheinungsjahr ?? "").trim(),
    (data.genre ?? "").trim(),
    (data.verlag ?? "").trim(),
    (data.coverDesign ?? "").trim(),
    (data.hintergrund ?? "").trim(),
    (data.thema ?? "").trim(),
    (data.hauptfigur ?? "").trim(),
    (data.inhalte ?? "").trim(),
    (data.autorHerkunft ?? "").trim(),
    (data.autorBeruf ?? "").trim(),
    (data.autorStil ?? "").trim(),
    imgFingerprint(data.coverImg),
    imgFingerprint(data.autorImg),
    (musikTrackId ?? "").trim() || "default",
  ];

  const payload = parts.join("\u001f");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function sanitizeReelImageDataUrl(value: unknown, fallback?: string): string | undefined {
  if (value === null || value === "") return undefined;
  if (
    typeof value === "string" &&
    value.startsWith("data:image/") &&
    value.length <= 4_000_000
  ) {
    return value;
  }
  return fallback;
}
