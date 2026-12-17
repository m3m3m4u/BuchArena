import {
  BUCHVIDEO_SPEAKER_TEXT_LIMITS,
  BUCHVIDEO_SPOKEN_SLIDES,
  BUCHVIDEO_TEXT_LIMITS as limits,
  createEmptySlideData,
  type BuchvideoProjectDTO,
  type BuchvideoSlideData,
  type BuchvideoSlideNumber,
  type BuchvideoSpokenSlide,
} from "@/lib/buchvideo-types";

type SlideTextKey = Exclude<Extract<keyof BuchvideoSlideData, keyof typeof limits>, "zusammenfassung">;

export const BUCHVIDEO_SLIDE_TEXT_FIELDS: Record<BuchvideoSlideNumber, readonly [SlideTextKey, string][]> = {
  1: [["buchtitel", "Buchtitel"], ["untertitel", "Untertitel"], ["autorName", "Autor:innen"]],
  2: [["erscheinungsjahr", "Erscheinungsjahr"], ["genre", "Genre"], ["verlag", "Verlag"], ["coverInfo", "Cover-Design"], ["besonderheit", "Besonderheit"]],
  3: [["hauptfigur", "Hauptfigur"], ["thema", "Thema"], ["inhalt", "Inhalt"], ["schwerpunkt", "Schwerpunkt"]],
  4: [["autorHeading", "Überschrift"], ["autorDisplayName", "Angezeigter Name"], ["autorHerkunft", "Herkunft"], ["autorBeruf", "Beruf"], ["autorStil", "Schreibstil"], ["autorMotivation", "Motivation"]],
  5: [],
};

export function getChangedBuchvideoSlides(previous: BuchvideoSlideData, next: BuchvideoSlideData): BuchvideoSlideNumber[] {
  return ([1, 2, 3, 4, 5] as const).filter((slide) => {
    if (BUCHVIDEO_SLIDE_TEXT_FIELDS[slide].some(([key]) => (previous[key] ?? "") !== (next[key] ?? ""))) return true;
    if (slide === 1) return previous.coverImg !== next.coverImg;
    if (slide === 4) {
      const previousName = previous.autorDisplayName?.trim() || previous.autorName;
      const nextName = next.autorDisplayName?.trim() || next.autorName;
      return previous.autorImg !== next.autorImg || previousName !== nextName;
    }
    return slide === 5 && next.zusammenfassung.some((text, index) => text !== (previous.zusammenfassung?.[index] ?? ""));
  });
}

export const BUCHVIDEO_SLIDE_TEXT_LIMIT = 600;

export function getSlideTextLengths(slides: BuchvideoSlideData) {
  const length = (...texts: (string | undefined)[]) =>
    texts.reduce((total, text) => total + (text?.length ?? 0), 0);

  return {
    1: length(slides.buchtitel, slides.untertitel, slides.autorName),
    2: length(slides.erscheinungsjahr, slides.genre, slides.verlag, slides.coverInfo, slides.besonderheit),
    3: length(slides.hauptfigur, slides.thema, slides.inhalt, slides.schwerpunkt),
    4: length(
      slides.autorHeading || "Die Autorin",
      slides.autorDisplayName?.trim() ? slides.autorDisplayName : slides.autorName,
      slides.autorHerkunft, slides.autorBeruf, slides.autorStil, slides.autorMotivation,
    ),
    5: length(...(slides.zusammenfassung ?? [])),
  };
}

export function findOverlongSlide(slides: BuchvideoSlideData) {
  const lengths = getSlideTextLengths(slides);
  return ([1, 2, 3, 4, 5] as const).find((number) => lengths[number] > BUCHVIDEO_SLIDE_TEXT_LIMIT);
}

export function slideTextLimitMessage(slide: number): string {
  return `Auf Folie ${slide} sind höchstens ${BUCHVIDEO_SLIDE_TEXT_LIMIT} Zeichen Folientext erlaubt.`;
}

function limitedText(value: unknown, previous: string | undefined, max: number): string {
  if (typeof value !== "string") return "";
  const clean = value.trim();
  // Keep older drafts intact and allow them to be shortened in stages.
  return clean.slice(0, Math.max(max, previous?.length ?? 0)).toWellFormed();
}

function optionalImage(value: unknown, fallback?: string): string | undefined {
  if (value === null || value === "") return undefined;
  if (typeof value === "string" && value.startsWith("data:image/") && value.length <= 2_500_000) {
    return value;
  }
  return fallback;
}

export function sanitizeSlideData(
  input: unknown,
  fallback?: BuchvideoSlideData,
): BuchvideoSlideData {
  const base = fallback ? { ...fallback } : createEmptySlideData();
  if (!input || typeof input !== "object") return base;
  const obj = input as Record<string, unknown>;

  function slideText(key: SlideTextKey) {
    return limitedText(obj[key] ?? base[key], base[key], limits[key]);
  }

  const previousBullets = base.zusammenfassung ?? [];
  const rawBullets = Array.isArray(obj.zusammenfassung)
    ? obj.zusammenfassung
    : previousBullets;
  const zusammenfassung: [string, string, string, string] = [
    limitedText(rawBullets[0], previousBullets[0], limits.zusammenfassung),
    limitedText(rawBullets[1], previousBullets[1], limits.zusammenfassung),
    limitedText(rawBullets[2], previousBullets[2], limits.zusammenfassung),
    limitedText(rawBullets[3], previousBullets[3], limits.zusammenfassung),
  ];

  return {
    buchtitel: slideText("buchtitel"),
    untertitel: slideText("untertitel"),
    autorName: slideText("autorName"),
    coverImg: optionalImage(obj.coverImg, base.coverImg),
    erscheinungsjahr: slideText("erscheinungsjahr"),
    genre: slideText("genre"),
    verlag: slideText("verlag"),
    coverInfo: slideText("coverInfo"),
    besonderheit: slideText("besonderheit"),
    hauptfigur: slideText("hauptfigur"),
    thema: slideText("thema"),
    inhalt: slideText("inhalt"),
    schwerpunkt: slideText("schwerpunkt"),
    autorHeading: slideText("autorHeading") || "Die Autorin",
    autorDisplayName: slideText("autorDisplayName"),
    autorImg: optionalImage(obj.autorImg, base.autorImg),
    autorHerkunft: slideText("autorHerkunft"),
    autorBeruf: slideText("autorBeruf"),
    autorStil: slideText("autorStil"),
    autorMotivation: slideText("autorMotivation"),
    zusammenfassung,
  };
}

export function sanitizeSpeakerTexts(
  input: unknown,
  fallback?: [string, string, string, string, string],
): [string, string, string, string, string] {
  const texts = Array.isArray(input) ? input : [];
  const normalize = (value: unknown) =>
    typeof value === "string" ? value.trim().toWellFormed() : "";
  return [
    normalize(texts[0] ?? fallback?.[0]),
    normalize(texts[1] ?? fallback?.[1]),
    normalize(texts[2] ?? fallback?.[2]),
    normalize(texts[3] ?? fallback?.[3]),
    "",
  ];
}

export function findOverlongSpeakerText(speakerTexts: readonly string[]) {
  return BUCHVIDEO_SPOKEN_SLIDES.find(
    (slide) => (speakerTexts[slide - 1]?.length ?? 0) > BUCHVIDEO_SPEAKER_TEXT_LIMITS[slide],
  );
}

export function speakerTextLimitMessage(slide: BuchvideoSpokenSlide): string {
  return `Der Sprechertext auf Folie ${slide} darf höchstens ${BUCHVIDEO_SPEAKER_TEXT_LIMITS[slide]} Zeichen lang sein.`;
}

export function validateProjectForSpeakerRelease(
  slides: BuchvideoSlideData,
  speakerTexts: [string, string, string, string, string],
): string | null {
  const overlongSlide = findOverlongSlide(slides);
  if (overlongSlide) return slideTextLimitMessage(overlongSlide);
  const overlongSpeakerSlide = findOverlongSpeakerText(speakerTexts);
  if (overlongSpeakerSlide) return speakerTextLimitMessage(overlongSpeakerSlide);

  if (!slides.buchtitel.trim()) {
    return "Bitte gib einen Buchtitel auf Folie 1 an.";
  }
  if (!slides.autorName.trim()) {
    return "Bitte gib den Autor auf Folie 1 an.";
  }
  for (const slide of BUCHVIDEO_SPOKEN_SLIDES) {
    if (!speakerTexts[slide - 1]?.trim()) {
      return `Bitte fülle den Sprechertext für Folie ${slide} aus.`;
    }
  }
  return null;
}

export function hasBuchvideoAuthorSlideData(
  project: Pick<BuchvideoProjectDTO, "slides" | "speakerTexts">,
): boolean {
  const { slides, speakerTexts } = project;
  return Boolean(
    slides.autorDisplayName?.trim() ||
      slides.autorHerkunft?.trim() ||
      slides.autorBeruf?.trim() ||
      slides.autorStil?.trim() ||
      slides.autorMotivation?.trim() ||
      slides.autorImg ||
      speakerTexts?.[3]?.trim(),
  );
}

export function applyBuchvideoAuthorSlide(
  currentSlides: BuchvideoSlideData,
  currentSpeakerTexts: [string, string, string, string, string],
  source: Pick<BuchvideoProjectDTO, "slides" | "speakerTexts">,
  options?: { includeSpeakerText?: boolean },
): {
  slides: BuchvideoSlideData;
  speakerTexts: [string, string, string, string, string];
} {
  const nextSlides: BuchvideoSlideData = {
    ...currentSlides,
    autorHeading:
      source.slides.autorHeading || currentSlides.autorHeading || "Die Autorin",
    autorDisplayName:
      source.slides.autorDisplayName.trim() || source.slides.autorName.trim(),
    autorImg: source.slides.autorImg,
    autorHerkunft: source.slides.autorHerkunft,
    autorBeruf: source.slides.autorBeruf,
    autorStil: source.slides.autorStil,
    autorMotivation: source.slides.autorMotivation,
  };

  const nextSpeakerTexts: [string, string, string, string, string] = [
    ...currentSpeakerTexts,
  ];
  if (
    options?.includeSpeakerText !== false &&
    source.speakerTexts?.[3]?.trim()
  ) {
    nextSpeakerTexts[3] = source.speakerTexts[3];
  }

  return {
    slides: nextSlides,
    speakerTexts: nextSpeakerTexts,
  };
}
