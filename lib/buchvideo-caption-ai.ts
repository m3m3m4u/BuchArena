import {
  BUCHVIDEO_SPOKEN_SLIDES,
  type BuchvideoCaption,
  type BuchvideoProjectDTO,
} from "@/lib/buchvideo-types";

export interface BuchvideoCaptionProvider {
  name: "placeholder" | "openai";
  generate(
    project: Pick<
      BuchvideoProjectDTO,
      "slides" | "speakerTexts" | "authorInstagram"
    >,
    prompt: string,
  ): Promise<{ text: string; aiConnected: boolean }>;
}

function cleanInstagramHandle(raw?: string): string {
  if (!raw) return "";
  let s = raw.trim();
  s = s.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "");
  s = s.replace(/[/?#].*$/, "");
  s = s.replace(/^@+/, "");
  return s ? `@${s}` : "";
}

function makeHashtag(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, "")
    .toLowerCase()
    .slice(0, 28);
  return cleaned ? `#${cleaned}` : "";
}

export function buildBuchvideoCaptionPrompt(
  project: Pick<
    BuchvideoProjectDTO,
    "slides" | "speakerTexts" | "authorInstagram"
  >,
): string {
  const { slides, speakerTexts, authorInstagram } = project;
  const insta = cleanInstagramHandle(authorInstagram);
  const bullets = slides.zusammenfassung.filter((b) => b.trim()).join(" | ");

  return [
    "Erstelle eine aktivierende, professionelle deutsche Social-Media-Caption (Instagram Reel / YouTube Shorts / TikTok) für folgende Buchvorstellung auf BuchArena.org:",
    "",
    `Buchtitel: ${slides.buchtitel || "-"}`,
    slides.untertitel ? `Untertitel: ${slides.untertitel}` : "",
    `Autor: ${slides.autorDisplayName || slides.autorName || "-"}${insta ? ` (${insta})` : ""}`,
    `Genre: ${slides.genre || "-"}`,
    `Erscheinungsjahr: ${slides.erscheinungsjahr || "-"}`,
    `Verlag: ${slides.verlag || "-"}`,
    `Besonderheit: ${slides.besonderheit || "-"}`,
    `Hauptfigur: ${slides.hauptfigur || "-"}`,
    `Thema: ${slides.thema || "-"}`,
    `Inhalt: ${slides.inhalt || "-"}`,
    `Schwerpunkt: ${slides.schwerpunkt || "-"}`,
    `Autor-Infos: Herkunft=${slides.autorHerkunft || "-"}, Beruf=${slides.autorBeruf || "-"}, Schreibstil=${slides.autorStil || "-"}, Motivation=${slides.autorMotivation || "-"}`,
    bullets ? `Zusammenfassung: ${bullets}` : "",
    "",
    "Sprechertexte aus dem Video:",
    ...BUCHVIDEO_SPOKEN_SLIDES.map((slide) => `Folie ${slide}: ${speakerTexts[slide - 1] || "-"}`),
    "",
    "Anforderungen:",
    "- Starker Hook in den ersten 2 Zeilen (ohne Spoiler).",
    "- Kurze, fesselnde Zusammenfassung und Lesegrund.",
    "- Autor inklusive Instagram-Handle erwähnen, falls vorhanden.",
    "- Call-to-Action mit Hinweis auf BuchArena.org.",
    "- 8–12 passende deutschsprachige Buch-Hashtags am Ende.",
  ]
    .filter(Boolean)
    .join("\n");
}

const placeholderProvider: BuchvideoCaptionProvider = {
  name: "placeholder",
  async generate(project) {
    const { slides, speakerTexts, authorInstagram } = project;
    const title = slides.buchtitel.trim() || "Buchtitel";
    const author =
      slides.autorDisplayName.trim() || slides.autorName.trim() || "Autor/in";
    const insta = cleanInstagramHandle(authorInstagram);
    const authorMention = insta ? `${author} (${insta})` : author;

    const hookSource =
      speakerTexts[1]?.trim() ||
      speakerTexts[2]?.trim() ||
      slides.inhalt.trim() ||
      slides.thema.trim();

    const bullets = slides.zusammenfassung
      .map((b) => b.trim())
      .filter(Boolean)
      .slice(0, 4);

    const lines: string[] = [
      `📖 Buchvorstellung: »${title}«${slides.untertitel ? ` – ${slides.untertitel}` : ""}`,
      `✍️ Von ${authorMention}`,
      "",
    ];

    if (hookSource) {
      lines.push(hookSource);
      lines.push("");
    }

    const facts: string[] = [];
    if (slides.genre.trim()) facts.push(`📚 Genre: ${slides.genre.trim()}`);
    if (slides.thema.trim()) facts.push(`🔍 Thema: ${slides.thema.trim()}`);
    if (slides.hauptfigur.trim()) {
      facts.push(`👤 Hauptfigur: ${slides.hauptfigur.trim()}`);
    }
    if (slides.besonderheit.trim()) {
      facts.push(`✨ Besonderheit: ${slides.besonderheit.trim()}`);
    }
    if (facts.length > 0) {
      lines.push(...facts);
      lines.push("");
    }

    if (bullets.length > 0) {
      lines.push("Auf einen Blick:");
      for (const b of bullets) {
        lines.push(`• ${b}`);
      }
      lines.push("");
    }

    lines.push(
      "👉 Noch mehr Buchempfehlungen, Leseproben und Autoren findest du auf bucharena.org!",
    );
    lines.push("");

    const hashtags = Array.from(
      new Set(
        [
          "#bucharena",
          "#buchempfehlung",
          "#buchtipp",
          "#bookstagramgermany",
          "#bücherliebe",
          "#lesen",
          "#buchvorstellung",
          makeHashtag(slides.genre),
          makeHashtag(author),
          makeHashtag(title),
        ].filter(Boolean),
      ),
    );
    lines.push(hashtags.join(" "));

    return { text: lines.join("\n"), aiConnected: false };
  },
};

const openAiProvider: BuchvideoCaptionProvider = {
  name: "openai",
  async generate(_project, prompt) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY ist nicht konfiguriert.");
    }
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ apiKey });
    const model = process.env.BUCHVIDEO_AI_MODEL || "gpt-4o-mini";
    const res = await client.chat.completions.create({
      model,
      temperature: 0.7,
      messages: [
        {
          role: "system",
          content:
            "Du bist Redakteur bei BuchArena.org und schreibst mitreißende, authentische Social-Media-Captions auf Deutsch.",
        },
        { role: "user", content: prompt },
      ],
    });
    const text = res.choices[0]?.message?.content?.trim();
    if (!text) {
      throw new Error("Die KI hat keine Caption zurückgegeben.");
    }
    return { text, aiConnected: true };
  },
};

export async function generateBuchvideoCaption(
  project: Pick<
    BuchvideoProjectDTO,
    "slides" | "speakerTexts" | "authorInstagram"
  >,
): Promise<BuchvideoCaption> {
  const promptPreview = buildBuchvideoCaptionPrompt(project);
  const configured = (process.env.BUCHVIDEO_AI_PROVIDER || "placeholder")
    .trim()
    .toLowerCase();

  let provider: BuchvideoCaptionProvider = placeholderProvider;
  if (configured === "openai" && process.env.OPENAI_API_KEY) {
    provider = openAiProvider;
  }

  const now = new Date().toISOString();
  const result = await provider.generate(project, promptPreview);

  return {
    text: result.text,
    provider: provider.name,
    aiConnected: result.aiConnected,
    promptPreview,
    generatedAt: now,
    updatedAt: now,
  };
}
