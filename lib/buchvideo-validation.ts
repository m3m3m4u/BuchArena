import {
  createEmptySlideData,
  type BuchvideoSlideData,
} from "@/lib/buchvideo-types";

function str(val: unknown, max = 400): string {
  return typeof val === "string" ? val.trim().slice(0, max) : "";
}

export function sanitizeSlideData(
  input: unknown,
  fallback?: BuchvideoSlideData,
): BuchvideoSlideData {
  const base = fallback ? { ...fallback } : createEmptySlideData();
  if (!input || typeof input !== "object") return base;
  const obj = input as Record<string, unknown>;

  const coverRaw = obj.coverImg;
  let coverImg = base.coverImg;
  if (coverRaw === null || coverRaw === "") {
    coverImg = undefined;
  } else if (
    typeof coverRaw === "string" &&
    coverRaw.startsWith("data:image/") &&
    coverRaw.length <= 2_500_000
  ) {
    coverImg = coverRaw;
  }

  const rawBullets = Array.isArray(obj.zusammenfassung)
    ? obj.zusammenfassung
    : base.zusammenfassung;
  const zusammenfassung: [string, string, string, string] = [
    str(rawBullets[0], 220),
    str(rawBullets[1], 220),
    str(rawBullets[2], 220),
    str(rawBullets[3], 220),
  ];

  return {
    buchtitel: str(obj.buchtitel ?? base.buchtitel, 160),
    untertitel: str(obj.untertitel ?? base.untertitel, 220),
    autorName: str(obj.autorName ?? base.autorName, 160),
    coverImg,
    erscheinungsjahr: str(obj.erscheinungsjahr ?? base.erscheinungsjahr, 20),
    genre: str(obj.genre ?? base.genre, 120),
    verlag: str(obj.verlag ?? base.verlag, 160),
    coverInfo: str(obj.coverInfo ?? base.coverInfo, 220),
    besonderheit: str(obj.besonderheit ?? base.besonderheit, 400),
    hauptfigur: str(obj.hauptfigur ?? base.hauptfigur, 400),
    thema: str(obj.thema ?? base.thema, 400),
    inhalt: str(obj.inhalt ?? base.inhalt, 500),
    schwerpunkt: str(obj.schwerpunkt ?? base.schwerpunkt, 400),
    autorHeading: str(obj.autorHeading ?? base.autorHeading, 80) || "Die Autorin",
    autorDisplayName: str(obj.autorDisplayName ?? base.autorDisplayName, 160),
    autorHerkunft: str(obj.autorHerkunft ?? base.autorHerkunft, 180),
    autorBeruf: str(obj.autorBeruf ?? base.autorBeruf, 220),
    autorStil: str(obj.autorStil ?? base.autorStil, 240),
    autorMotivation: str(obj.autorMotivation ?? base.autorMotivation, 400),
    zusammenfassung,
  };
}

export function sanitizeSpeakerTexts(
  input: unknown,
  fallback?: [string, string, string, string, string],
): [string, string, string, string, string] {
  const base: [string, string, string, string, string] = fallback
    ? [...fallback]
    : ["", "", "", "", ""];
  if (!Array.isArray(input)) return base;
  return [
    str(input[0] ?? base[0], 2500),
    str(input[1] ?? base[1], 2500),
    str(input[2] ?? base[2], 2500),
    str(input[3] ?? base[3], 2500),
    str(input[4] ?? base[4], 2500),
  ];
}

export function validateProjectForSpeakerRelease(
  slides: BuchvideoSlideData,
  speakerTexts: [string, string, string, string, string],
): string | null {
  if (!slides.buchtitel.trim()) {
    return "Bitte gib einen Buchtitel auf Folie 1 an.";
  }
  if (!slides.autorName.trim()) {
    return "Bitte gib den Autor auf Folie 1 an.";
  }
  for (let i = 0; i < 5; i++) {
    if (!speakerTexts[i]?.trim()) {
      return `Bitte fülle den Sprechertext für Folie ${i + 1} aus.`;
    }
  }
  return null;
}
