import { localDraftSchema, type LocalDraft } from "./local-draft";
import { defaultEvaluationForm } from "./course-evaluation";

export const EXAMPLE_DIAGRAM_URL = "/schreibwerkstatt/beispiel/dramaturgie-spannungskurve.png";
export const EXAMPLE_PDF_URL = "/schreibwerkstatt/beispiel/szenen-checkliste.pdf";
export const EXAMPLE_AUDIO_URL = "/schreibwerkstatt/beispiel/hoerprobe-satzrhythmus.mp3";
export const EXAMPLE_YOUTUBE_URL = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";

// Deterministic UUID helper so SSR and client hydration always match 1:1.
function id(group: number, index: number): string {
  const g = group.toString(16).padStart(4, "0");
  const n = index.toString(16).padStart(12, "0");
  return `00000000-${g}-4000-8000-${n}`;
}

export type ExampleFormatEntry = {
  id: string;
  group: "content" | "exercise" | "feature";
  label: string;
  description: string;
  lessonId?: string;
};

const L1 = id(1, 1);
const L2 = id(1, 2);
const L3 = id(1, 3);
const L4 = id(1, 4);

const rawExampleDraft = {
  version: 5 as const,
  language: "de" as const,
  title: "Beispielkurs: Alle Formate der Schreibwerkstatt entdecken",
  summary:
    "Dieser unveröffentlichte Demo-Kurs zeigt alle Inhaltsblöcke, Rich-Text-Funktionen, Glossar-Popovers, alle 13 Übungsformate sowie das Abschluss-Feedback – direkt zum Ausprobieren, ohne Buchung.",
  description:
    "Willkommen in der Format-Vorschau der BuchArena Schreibwerkstatt!\n\nDieser Beispielkurs ist bewusst nicht buchbar und erscheint nicht im öffentlichen Kursverzeichnis. Er richtet sich an Autorinnen, Autoren und künftige Kursersteller, die alle Möglichkeiten der Plattform einmal in Aktion erleben möchten.\n\nIn vier kompakten Lektionen findest du sämtliche Inhaltsblöcke (formatierter Text mit Tabelle, Zitat, Code, Formel, Bild, YouTube-Video mit Transkript, PDF-Download und MP3-Audio) sowie alle 13 interaktiven Übungsformate – inklusive Hinweisen, Erklärungen, Musterlösungen und Selbstvergleich.",
  targetAudience:
    "Autorinnen, Autoren und Kursersteller, die einen eigenen Onlinekurs in der BuchArena Schreibwerkstatt planen und vorab alle verfügbaren Formate testen möchten.",
  prerequisites:
    "Keine Vorkenntnisse nötig. Du kannst jede Lektion und Übung direkt im Browser ausprobieren – nichts wird gespeichert oder gebucht.",
  outcomes: [
    "Alle vier Inhaltsblöcke (Text, Bild, Video mit Transkript, Dokument/Audio) kennenlernen",
    "Alle 13 interaktiven Übungsformate inklusive Untervarianten selbst ausprobieren",
    "Glossar-Begriffe, optionale Hinweise und Erklärungen in Aktion sehen",
    "Den Aufbau des freiwilligen Abschluss-Feedbacks am Kursende prüfen",
  ],
  priceCents: 2900,
  feedbackForm: defaultEvaluationForm("de"),
  glossary: [
    {
      id: id(90, 1),
      term: "Exposition",
      definition:
        "Der Einstieg einer Geschichte oder Szene, in dem Figuren, Ort, Ausgangssituation und das erste Spannungsfeld eingeführt werden.",
    },
    {
      id: id(90, 2),
      term: "Spannungsbogen",
      definition:
        "Der dramaturgische Verlauf einer Erzählung: vom ruhigen Beginn über steigende Konflikte bis zum Höhepunkt und der anschließenden Auflösung.",
    },
    {
      id: id(90, 3),
      term: "Klimax",
      definition:
        "Der emotionale oder handlungstragende Höhepunkt (Wendepunkt), an dem der zentrale Konflikt kulminiert.",
    },
    {
      id: id(90, 4),
      term: "Show, don't tell",
      definition:
        "Schreibprinzip, bei dem Gefühle und Eigenschaften durch Handlungen, Körpersprache und Sinnesdetails gezeigt statt bloß benannt werden.",
    },
  ],
  lessons: [
    // =========================================================================
    // LEKTION 1: Alle Inhaltsblöcke & Rich-Text-Elemente
    // =========================================================================
    {
      id: L1,
      title: "1. Inhalte vermitteln: Text, Glossar, Medien & Downloads",
      isPreview: true,
      blocks: [
        {
          id: id(10, 1),
          type: "richText" as const,
          title: "Formatierter Lehrtext (Rich Text, Glossar, Tabelle & Formel)",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "heading",
                attrs: { level: 2 },
                content: [{ type: "text", text: "Alles, was der Text-Editor kann" }],
              },
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "In einem Textblock kombinierst du " },
                  { type: "text", text: "Fettdruck", marks: [{ type: "bold" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Kursivschrift", marks: [{ type: "italic" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Unterstreichung", marks: [{ type: "underline" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Durchstreichung", marks: [{ type: "strike" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Textmarkierung", marks: [{ type: "highlight" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Inline-Code", marks: [{ type: "code" }] },
                  { type: "text", text: " sowie " },
                  {
                    type: "text",
                    text: "externe Links",
                    marks: [{ type: "link", attrs: { href: "https://bucharena.org" } }],
                  },
                  { type: "text", text: "." },
                ],
              },
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Klickbare Glossar-Begriffe werden automatisch erkannt: Tippe oder klicke zum Beispiel auf Exposition, Spannungsbogen, Klimax oder Show, don't tell, um die Erklärung direkt als Popover zu öffnen.",
                  },
                ],
              },
              {
                type: "blockquote",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      {
                        type: "text",
                        text: "„Eine gute Szene beginnt so spät wie möglich und endet so früh wie nötig – und dazwischen verändert sich etwas.“",
                      },
                    ],
                  },
                ],
              },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Aufzählung & nummerierte Schritte" }],
              },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Aufzählungspunkt: Konkretes Szenenziel festlegen" }],
                      },
                    ],
                  },
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Aufzählungspunkt: Glaubwürdiges Hindernis einbauen" }],
                      },
                    ],
                  },
                ],
              },
              {
                type: "orderedList",
                attrs: { start: 1 },
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Erster Schritt: Rohfassung ohne Perfektionismus schreiben" }],
                      },
                    ],
                  },
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Zweiter Schritt: Text auf Tempo, Dialog und Rhythmus prüfen" }],
                      },
                    ],
                  },
                ],
              },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Tabellen-Beispiel: Erzählperspektiven im Vergleich" }],
              },
              {
                type: "table",
                content: [
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Perspektive" }] }],
                      },
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Stärke" }] }],
                      },
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Typischer Stolperstein" }] }],
                      },
                    ],
                  },
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Ich-Erzähler" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Hohe Nähe & subjektive Stimme" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Eingeschränkter Wissenshorizont" }] }],
                      },
                    ],
                  },
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Personaler Erzähler" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Flexibler Perspektivwechsel je Kapitel" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Head-Hopping innerhalb einer Szene" }] }],
                      },
                    ],
                  },
                ],
              },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Code-Block & LaTeX-Formel" }],
              },
              {
                type: "codeBlock",
                attrs: { language: "text" },
                content: [
                  {
                    type: "text",
                    text: "Szene = Figur + Ziel + Hindernis + Veränderung",
                  },
                ],
              },
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Mathematische Formeln werden automatisch über LaTeX gesetzt – zum Beispiel für die geschätzte Lesezeit einer Szene:",
                  },
                ],
              },
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "$$\\text{Lesezeit (Min)} = \\frac{\\text{Wörter}}{200}$$",
                  },
                ],
              },
              { type: "horizontalRule" },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Eingebettetes Bild direkt im Textblock" }],
              },
              {
                type: "image",
                attrs: {
                  src: EXAMPLE_DIAGRAM_URL,
                  alt: "Diagramm des klassischen Spannungsbogens mit vier markierten Phasen A bis D",
                  width: "100%",
                  align: "center",
                },
              },
            ],
          },
        },
        {
          id: id(10, 2),
          type: "image" as const,
          title: "Eigenständiger Bild-Block mit Bildunterschrift",
          url: EXAMPLE_DIAGRAM_URL,
          alt: "Klassischer Spannungsbogen mit den vier markierten Abschnitten A, B, C und D",
          caption: "Bild-Block: Der klassische Spannungsbogen – wir nutzen dasselbe Diagramm in Lektion 4 für Bildzuordnung und Hotspot-Aufgaben.",
        },
        {
          id: id(10, 3),
          type: "video" as const,
          title: "Video-Block (YouTube mit Datenschutz-Klick & Transkript)",
          url: EXAMPLE_YOUTUBE_URL,
          transcript:
            "Dies ist das aufklappbare Video-Transkript. Hier können Kursersteller den gesprochenen Inhalt, Kapitelmarken oder eine barrierefreie Zusammenfassung hinterlegen. Bei YouTube-Links lädt das Video erst nach aktiver Zustimmung (Zwei-Klick-Lösung). Alternativ lassen sich auch eigene MP4- oder WebM-Videos direkt hochladen.",
          durationSeconds: 596,
        },
        {
          id: id(10, 4),
          type: "pdf" as const,
          title: "Dokument-Block (PDF mit Direktansicht & Download)",
          url: EXAMPLE_PDF_URL,
          fileName: "szenen-checkliste.pdf",
          mimeType: "application/pdf",
          description:
            "Arbeitsblätter, Checklisten und Handouts lassen sich als PDF einbinden – Lernende können sie direkt im neuen Tab öffnen oder herunterladen. Auch DOCX, XLSX, PPTX, EPUB, ZIP, CSV oder TXT werden unterstützt.",
        },
        {
          id: id(10, 5),
          type: "pdf" as const,
          title: "Audio-Datei im Dokument-Block (MP3-Player integriert)",
          url: EXAMPLE_AUDIO_URL,
          fileName: "hoerprobe-satzrhythmus.mp3",
          mimeType: "audio/mpeg",
          description:
            "Audio-Dateien (MP3, WAV, M4A) erhalten automatisch einen integrierten Player direkt in der Lektion plus Download-Link. Ideal für Hörübungen, Aussprachebeispiele oder geführte Schreibimpulse.",
        },
      ],
      questions: [],
    },

    // =========================================================================
    // LEKTION 2: Auswahl-, Wahr/Falsch-, Sortier-, Zuordnungs- & Matrix-Übungen
    // =========================================================================
    {
      id: L2,
      title: "2. Auswahl-, Reihenfolge- & Zuordnungsübungen",
      isPreview: false,
      blocks: [
        {
          id: id(20, 1),
          type: "richText" as const,
          title: "Überblick über diese Lektion",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "In dieser Lektion probierst du sechs interaktive Übungstypen aus: Einzelauswahl, Mehrfachauswahl (mit Medienkarten), Wahr/Falsch-Aussagentabelle, Sortieren, Paare zuordnen und Kategorisierungsmatrix. Fast alle Fragen enthalten zusätzlich einen optionalen Tipp sowie eine Erklärung nach dem Prüfen.",
                  },
                ],
              },
            ],
          },
        },
      ],
      questions: [
        // 1. singleChoice
        {
          id: id(21, 1),
          type: "singleChoice" as const,
          prompt: "Einzelauswahl: Welche Aussage beschreibt das Prinzip „Show, don't tell“ am treffendsten?",
          hint: "Denke an den Unterschied zwischen einer reinen Behauptung und einer sichtbaren Handlung.",
          explanation:
            "Bei „Show, don't tell“ erleben Lesende Gefühle und Eigenschaften über Handlungen, Dialoge und Sinnesdetails, statt sie nur als Adjektiv vorgesetzt zu bekommen.",
          shuffleOptions: true,
          options: [
            { id: id(22, 1), text: "Gefühle werden durch Handlungen, Körpersprache und Details erlebbar gemacht." },
            { id: id(22, 2), text: "Jede Szene muss mindestens drei Adjektive pro Absatz enthalten." },
            { id: id(22, 3), text: "Dialoge sollten komplett durch indirekte Rede ersetzt werden." },
            { id: id(22, 4), text: "Der Erzähler erklärt am Kapitelende stets die Moral der Geschichte." },
          ],
          correctOptionIds: [id(22, 1)],
        },
        // 2. multipleChoice (inkl. Bild- & Audio-Medienoptionen)
        {
          id: id(21, 2),
          type: "multipleChoice" as const,
          prompt: "Mehrfachauswahl (mit optionalen Bild- & Audiokarten): Welche Elemente gehören zu einer starken Szene?",
          hint: "Mehrere Antworten sind richtig. Auch Antwortoptionen selbst können Bilder oder MP3-Hörproben tragen!",
          explanation:
            "Ein konkretes Ziel, ein glaubwürdiges Hindernis und eine spürbare Veränderung treiben eine Szene voran. Seitenlange Wetterberichte ohne Bezug zur Figur bremsen meist.",
          media: {
            type: "audio" as const,
            url: EXAMPLE_AUDIO_URL,
            alt: "Kurze Hörprobe als Beispiel für Frage-Audio",
          },
          shuffleOptions: false,
          options: [
            {
              id: id(23, 1),
              text: "Ein klares Ziel der Perspektivfigur",
              media: {
                type: "image" as const,
                url: EXAMPLE_DIAGRAM_URL,
                alt: "Beispieldiagramm als Bildkarte an einer Antwortoption",
              },
            },
            { id: id(23, 2), text: "Ein inneres oder äußeres Hindernis" },
            { id: id(23, 3), text: "Eine Veränderung zwischen Anfang und Ende der Szene" },
            { id: id(23, 4), text: "Möglichst viele Füllwörter wie „eigentlich“ und „irgendwie“" },
          ],
          correctOptionIds: [id(23, 1), id(23, 2), id(23, 3)],
        },
        // 3. trueFalse
        {
          id: id(21, 3),
          type: "trueFalse" as const,
          prompt: "Wahr/Falsch-Aussagentabelle: Entscheide für jede Aussage zur Romandramaturgie, ob sie stimmt.",
          hint: "Prüfe jede Zeile einzeln – erst wenn alle Aussagen gewählt sind, lässt sich die Aufgabe abgeben.",
          explanation:
            "Die Exposition führt Ausgangssituation und Figuren ein; ein Konflikt muss nicht immer laut sein, er kann auch innerlich stattfinden; und die Auflösung rundet den Bogen nach dem Wendepunkt ab.",
          statements: [
            { id: id(24, 1), text: "In der Exposition lernen Lesende Ausgangssituation und Figuren kennen.", answer: true },
            { id: id(24, 2), text: "Ein glaubwürdiger Konflikt muss immer aus einer Verfolgungsjagd bestehen.", answer: false },
            { id: id(24, 3), text: "Die Klimax bildet den Höhe- und Wendepunkt der Spannungskurve.", answer: true },
            { id: id(24, 4), text: "Kurze, prägnante Sätze können in Action-Szenen das Lesetempo erhöhen.", answer: true },
          ],
        },
        // 4. sort
        {
          id: id(21, 4),
          type: "sort" as const,
          prompt: "Sortieraufgabe: Bringe die vier Phasen des klassischen Spannungsbogens in die richtige Reihenfolge.",
          hint: "Starte mit der Einführung der Figuren und ende nach dem Höhepunkt.",
          explanation:
            "Klassischer Ablauf: Exposition → Konflikt & steigende Spannung → Klimax (Wendepunkt) → Auflösung.",
          items: [
            { id: id(25, 1), text: "Exposition (Ausgangssituation & Figuren einführen)" },
            { id: id(25, 2), text: "Konflikt & steigende Handlung" },
            { id: id(25, 3), text: "Klimax (Höhe- und Wendepunkt)" },
            { id: id(25, 4), text: "Auflösung (neue Situation nach der Entscheidung)" },
          ],
        },
        // 5. match
        {
          id: id(21, 5),
          type: "match" as const,
          prompt: "Paare zuordnen: Verbinde jedes Stilmittel mit dem passenden Beispiel.",
          hint: "Achte auf Vergleichswörter wie „wie“ bei einem Vergleich und auf Vermenschlichung bei einer Personifikation.",
          explanation:
            "Ein Vergleich nutzt „wie“; eine Metapher setzt Bilder direkt gleich; die Personifikation verleiht Dingen menschliche Eigenschaften; die Alliteration wiederholt denselben Anlaut.",
          pairs: [
            { id: id(26, 1), left: "Vergleich", right: "Sie lief so schnell wie der Wind." },
            { id: id(26, 2), left: "Metapher", right: "Ein Meer aus Lichtern lag unter ihnen." },
            { id: id(26, 3), left: "Personifikation", right: "Der Wind flüsterte durch die Gassen." },
            { id: id(26, 4), left: "Alliteration", right: "Milch macht müde Männer munter." },
          ],
        },
        // 6. categorize
        {
          id: id(21, 6),
          type: "categorize" as const,
          prompt: "Kategorisierungsmatrix: Ordne jedes Hindernis dem passenden Konflikttyp zu (Mehrfachzuordnung möglich).",
          hint: "Manche Hindernisse wirken sowohl von außen als auch von innen auf die Figur.",
          explanation:
            "Versagensangst ist ein rein innerer Konflikt; Sturm oder verschlossene Tür sind äußere Hindernisse. Ein Ultimatum des Chefs erzeugt äußeren Zeitdruck und häufig zugleich inneren Gewissenskonflikt.",
          categories: [
            { id: id(27, 1), text: "Innerer Konflikt" },
            { id: id(27, 2), text: "Äußerer Konflikt" },
          ],
          items: [
            { id: id(28, 1), text: "Selbstzweifel und Angst vor Ablehnung", categoryIds: [id(27, 1)] },
            { id: id(28, 2), text: "Ein plötzlicher Schneesturm auf dem Pass", categoryIds: [id(27, 2)] },
            { id: id(28, 3), text: "Eine verschlossene Archivtür ohne Schlüssel", categoryIds: [id(27, 2)] },
            { id: id(28, 4), text: "Verrat durch die beste Freundin (beide Ebenen)", categoryIds: [id(27, 1), id(27, 2)] },
          ],
        },
      ],
      sequence: [
        { kind: "input" as const, id: id(20, 1) },
        { kind: "question" as const, id: id(21, 1) },
        { kind: "question" as const, id: id(21, 2) },
        { kind: "question" as const, id: id(21, 3) },
        { kind: "question" as const, id: id(21, 4) },
        { kind: "question" as const, id: id(21, 5) },
        { kind: "question" as const, id: id(21, 6) },
      ],
    },

    // =========================================================================
    // LEKTION 3: Text-, Lücken-, Fehlerkorrektur- & Zahlenübungen
    // =========================================================================
    {
      id: L3,
      title: "3. Text-, Lücken-, Korrektur- & Zahlenübungen",
      isPreview: false,
      blocks: [
        {
          id: id(30, 1),
          type: "richText" as const,
          title: "Hinweise zu den Text- und Zahlenformaten",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Hier findest du fünf weitere Aufgabentypen (zwei davon gleich in je zwei Varianten): Lückentext mit Wortbank und Ablenkern, Lückentext zum freien Eintippen mit mehreren Teilaufgaben, Kurzantwort mit Alternativen, Fehlerkorrektur direkt im Satz sowie Zahlenantworten (exakter Wert mit Toleranz und Zahlenbereich).",
                  },
                ],
              },
            ],
          },
        },
      ],
      questions: [
        // 7a. cloze (bank + distractors)
        {
          id: id(31, 1),
          type: "cloze" as const,
          prompt: "Lückentext (Wortbank mit Ablenkern): Ergänze die fehlenden Fachbegriffe.",
          hint: "Zwei Wörter in der Wortbank werden nicht gebraucht (Ablenker).",
          explanation:
            "Eine Szene baut auf einem Ziel und einem Hindernis auf; der stärkste Moment heißt Klimax.",
          inputMode: "bank" as const,
          text: "Am Anfang jeder Szene verfolgt die Figur ein [[Ziel]], dem sich ein [[Hindernis]] entgegenstellt. Am Höhepunkt, der sogenannten [[Klimax]], spitzt sich alles zu.",
          distractors: ["Fußnote", "Verlag"],
        },
        // 7b. cloze (text input + multiple items + alternatives)
        {
          id: id(31, 2),
          type: "cloze" as const,
          prompt: "Lückentext (freies Eintippen mit Alternativlösungen):",
          hint: "Groß- und Kleinschreibung spielt hier keine Rolle.",
          explanation:
            "Du kannst im Editor mehrere gültige Schreibweisen mit | trennen, z. B. [[Präteritum|Vergangenheit]].",
          inputMode: "text" as const,
          caseSensitive: false,
          text: "",
          items: [
            {
              id: id(32, 1),
              prompt: "Zeitform in Romanen",
              text: "Die meisten deutschsprachigen Romane sind im [[Präteritum|Vergangenheit]] geschrieben.",
            },
            {
              id: id(32, 2),
              prompt: "Erzählperspektive",
              text: "Spricht eine Figur durchgehend von „ich“, nennt man das den [[Ich-Erzähler|Ich Erzähler]].",
            },
          ],
        },
        // 8. shortAnswer
        {
          id: id(31, 3),
          type: "shortAnswer" as const,
          prompt: "Kurzantwort: Wie nennt man den Fachbegriff für den kurzen Verkaufstext auf der Rückseite eines Buches?",
          hint: "Er steht auf dem Buchrücken / der Umschlagseite U4 und soll Lust aufs Lesen machen.",
          explanation:
            "Gesucht war „Klappentext“ (auch „Umschlagtext“ oder „Rückentext“ werden hier als Alternativen akzeptiert).",
          answer: "Klappentext",
          alternatives: ["Umschlagtext", "Rückentext", "Buchrückentext"],
          caseSensitive: false,
        },
        // 9. errorCorrection
        {
          id: id(31, 4),
          type: "errorCorrection" as const,
          prompt: "Fehlerkorrektur im Text: Klicke die beiden falsch geschriebenen Wörter im Satz an und korrigiere sie.",
          hint: "Achte auf Großschreibung bei Nomen und auf die richtige Schreibweise des langen i-Lauts.",
          explanation:
            "Richtig heißt es: „Sie öffnete das Tagebuch und begann zu schreiben.“",
          text: "Sie öffnete das [[tagebuch|Tagebuch]] und [[began|begann]] sofort zu schreiben.",
          caseSensitive: true,
          requireCorrection: true,
          showErrorCount: true,
        },
        // 10a. numeric (exact + tolerance + unit)
        {
          id: id(31, 5),
          type: "numeric" as const,
          mode: "exact" as const,
          prompt: "Zahlenantwort (exakt mit Toleranz & Einheit): Ein Kapitel hat 2.400 Wörter. Bei 300 Wörtern pro Normseite – wie viele Normseiten umfasst es?",
          hint: "Teile 2.400 durch 300. Als Einheit wird „Seiten“ (oder „Normseiten“) akzeptiert.",
          explanation: "2.400 / 300 = 8 Normseiten (hier mit einer Toleranz von ±0,5).",
          answer: 8,
          tolerance: 0.5,
          unit: "Seiten",
          unitAliases: ["Seite", "Normseiten", "Normseite"],
        },
        // 10b. numeric (range)
        {
          id: id(31, 6),
          type: "numeric" as const,
          mode: "range" as const,
          prompt: "Zahlenantwort (Bereich): Nenne eine typische Wortanzahl für eine mittellange Kurzszene zwischen 800 und 1.500 Wörtern.",
          hint: "Jede Zahl zwischen 800 und 1500 mit der Einheit „Wörter“ gilt als richtig.",
          explanation:
            "Bei Bereichsaufgaben akzeptiert das System jede Eingabe zwischen dem festgelegten Minimum (800) und Maximum (1.500).",
          answer: null,
          tolerance: 0,
          min: 800,
          max: 1500,
          unit: "Wörter",
          unitAliases: ["Wort", "Wörtern"],
        },
      ],
      sequence: [
        { kind: "input" as const, id: id(30, 1) },
        { kind: "question" as const, id: id(31, 1) },
        { kind: "question" as const, id: id(31, 2) },
        { kind: "question" as const, id: id(31, 3) },
        { kind: "question" as const, id: id(31, 4) },
        { kind: "question" as const, id: id(31, 5) },
        { kind: "question" as const, id: id(31, 6) },
      ],
    },

    // =========================================================================
    // LEKTION 4: Bildübungen & Freitext mit Teilfragen & Selbstvergleich
    // =========================================================================
    {
      id: L4,
      title: "4. Bildübungen & Freitext mit Selbstvergleich",
      isPreview: false,
      blocks: [
        {
          id: id(40, 1),
          type: "richText" as const,
          title: "Visuelle Übungen & offene Schreibaufgaben",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Zum Abschluss warten die beiden interaktiven Bildformate (Bildzuordnung mit Pfeilen und anklickbare Bildbereiche / Hotspots) sowie eine mehrteilige Freitextaufgabe mit Musterlösung und Bewertungskriterien zum Selbstvergleich.",
                  },
                ],
              },
            ],
          },
        },
      ],
      questions: [
        // 11. imageLabel
        {
          id: id(41, 1),
          type: "imageLabel" as const,
          prompt: "Bildzuordnung mit Pfeilen: Ordne die vier Begriffe den markierten Punkten 1–4 auf dem Spannungsbogen zu.",
          hint: "Du kannst Begriffe anklicken und anschließend auf den passenden Marker tippen – oder direkt mit der Maus ziehen.",
          explanation:
            "Punkt 1 (A): Exposition · Punkt 2 (B): Konflikt & Steigung · Punkt 3 (C): Klimax (Wendepunkt) · Punkt 4 (D): Auflösung.",
          media: {
            type: "image" as const,
            url: EXAMPLE_DIAGRAM_URL,
            alt: "Spannungsbogen mit den vier Zonen A bis D zum Zuordnen",
          },
          markers: [
            { id: id(42, 1), x: 15, y: 66.1, label: "Exposition" },
            { id: id(42, 2), x: 41, y: 46.8, label: "Konflikt & Steigung" },
            { id: id(42, 3), x: 66, y: 28.2, label: "Klimax (Wendepunkt)" },
            { id: id(42, 4), x: 85.5, y: 60.5, label: "Auflösung" },
          ],
        },
        // 12. imageHotspot
        {
          id: id(41, 2),
          type: "imageHotspot" as const,
          prompt: "Bildbereich markieren (Hotspots): Klicke nacheinander die gesuchten Bereiche direkt im Diagramm an.",
          hint: "Es werden rechteckige und kreisförmige Zielbereiche unterstützt.",
          explanation:
            "Der Höhepunkt (Klimax) liegt oben in Bereich C; die Exposition liegt links unten in Bereich A; die Auflösung rechts in Bereich D.",
          media: {
            type: "image" as const,
            url: EXAMPLE_DIAGRAM_URL,
            alt: "Spannungsbogen-Diagramm zum Anklicken von Bereichen",
          },
          areas: [
            {
              id: id(43, 1),
              shape: "rect" as const,
              x: 15,
              y: 66.1,
              width: 16,
              height: 16,
              prompt: "Klicke auf die Exposition (Startbereich links).",
            },
            {
              id: id(43, 2),
              shape: "circle" as const,
              x: 66,
              y: 28.2,
              width: 18,
              height: 18,
              prompt: "Klicke auf den Höhepunkt der Kurve (Klimax).",
            },
            {
              id: id(43, 3),
              shape: "rect" as const,
              x: 85.5,
              y: 60.5,
              width: 16,
              height: 16,
              prompt: "Klicke auf die Auflösung (Endbereich rechts).",
            },
          ],
        },
        // 13. freeText (mit Teilfragen, Musterlösung & Bewertungskriterien)
        {
          id: id(41, 3),
          type: "freeText" as const,
          prompt: "Freitextaufgabe mit Selbstvergleich: Wandle eine abstrakte Gefühlsbehauptung in eine lebendige Szene um.",
          hint: "Zeige das Gefühl über Atmung, Haltung, Umgebung oder einen knappen Dialog – ohne das Wort „nervös“ oder „wütend“ zu benutzen.",
          explanation:
            "Bei Freitextfragen schreiben Lernende zuerst eine eigene Antwort und vergleichen sie anschließend anhand von Musterlösung und klaren Kriterien selbst.",
          sampleAnswer:
            "Er strich sich zum dritten Mal über das Revers, obwohl die Jacke längst glatt saß. Als der Türgriff klickte, zog er den Atem ein – und ließ ihn erst wieder los, als der Kellner den Raum betrat.",
          criteria:
            "Enthält mindestens eine konkrete körperliche Handlung, verzichtet auf direkte Gefühlsadjektive und vermittelt die Anspannung unmittelbar.",
          subQuestions: [
            {
              id: id(44, 1),
              prompt: "Aufgabe A: Zeige in 1–2 Sätzen, dass eine Figur nervös vor einem Gespräch wartet.",
              sampleAnswer:
                "Lea drehte den Kaffeebecher so lange zwischen den Fingern, bis der Pappdeckel nachgab. Jedes Mal, wenn im Flur Schritte hallten, hob sie den Kopf.",
              criteria: "Körpersprache oder Bewegung sichtbar · kein direktes Wort wie „nervös“ oder „aufgeregt“.",
            },
            {
              id: id(44, 2),
              prompt: "Aufgabe B: Formuliere einen kurzen ersten Satz, der sofort eine Frage im Kopf der Lesenden weckt.",
              sampleAnswer:
                "Der Brief lag seit sieben Jahren ungeöffnet in meiner Jackentasche – und heute war der Absender wieder in der Stadt.",
              criteria: "Macht neugierig auf das Warum/Was passiert jetzt · konkreter Gegenstand oder klare Ausgangslage.",
            },
          ],
        },
      ],
      sequence: [
        { kind: "input" as const, id: id(40, 1) },
        { kind: "question" as const, id: id(41, 1) },
        { kind: "question" as const, id: id(41, 2) },
        { kind: "question" as const, id: id(41, 3) },
      ],
    },
  ],
};

export const EXAMPLE_COURSE_DRAFT: LocalDraft = localDraftSchema.parse(rawExampleDraft);

export const EXAMPLE_FORMAT_CATALOG: ExampleFormatEntry[] = [
  // Inhaltsblöcke
  {
    id: "block-richText",
    group: "content",
    label: "Formatierter Text (Rich Text)",
    description: "Überschriften, Fett/Kursiv/Markierung, Zitat, Listen, Tabelle, Code, LaTeX-Formel, Inline-Bild und Links.",
    lessonId: L1,
  },
  {
    id: "block-image",
    group: "content",
    label: "Bild-Block",
    description: "Eigenständige Abbildung mit Alternativtext und optionaler Bildunterschrift.",
    lessonId: L1,
  },
  {
    id: "block-video",
    group: "content",
    label: "Video-Block (MP4 / WebM / YouTube)",
    description: "Eigene Uploads oder YouTube-Links mit datenschutzkonformer Zwei-Klick-Lösung und aufklappbarem Transkript.",
    lessonId: L1,
  },
  {
    id: "block-pdf",
    group: "content",
    label: "Dokument- & Audio-Block",
    description: "PDF-Direktansicht, Downloads (DOCX, XLSX, PPTX, EPUB, ZIP, CSV, TXT) sowie integrierter MP3/WAV/M4A-Audioplayer.",
    lessonId: L1,
  },
  // Übungsformate (alle 13 questionTypes)
  {
    id: "q-singleChoice",
    group: "exercise",
    label: "Einzelauswahl (Single Choice)",
    description: "Eine richtige Antwortoption, optional gemischt, mit Bild- oder Audio-Optionen.",
    lessonId: L2,
  },
  {
    id: "q-multipleChoice",
    group: "exercise",
    label: "Mehrfachauswahl (Multiple Choice)",
    description: "Mehrere richtige Optionen – hier inkl. Frage-Audio und Bildkarte an einer Antwortoption.",
    lessonId: L2,
  },
  {
    id: "q-trueFalse",
    group: "exercise",
    label: "Wahr/Falsch-Aussagentabelle",
    description: "Mehrere Aussagen tabellarisch mit „Wahr“ oder „Falsch“ bewerten.",
    lessonId: L2,
  },
  {
    id: "q-sort",
    group: "exercise",
    label: "Sortieraufgabe",
    description: "Einträge per Ziehen oder Pfeiltasten in die richtige Reihenfolge bringen.",
    lessonId: L2,
  },
  {
    id: "q-match",
    group: "exercise",
    label: "Paare zuordnen (Match)",
    description: "Zwei Spalten passend einander zuordnen (auch mit Bild- oder Audiokarten möglich).",
    lessonId: L2,
  },
  {
    id: "q-categorize",
    group: "exercise",
    label: "Kategorisierungsmatrix",
    description: "Elemente in eine oder mehrere Kategorien gleichzeitig einsortieren.",
    lessonId: L2,
  },
  {
    id: "q-cloze",
    group: "exercise",
    label: "Lückentext (Wortbank & Eintippen)",
    description: "Beide Modi enthalten: Auswahl aus Wortbank mit Ablenkern sowie freies Eintippen mit Alternativlösungen und Teilaufgaben.",
    lessonId: L3,
  },
  {
    id: "q-shortAnswer",
    group: "exercise",
    label: "Kurzantwort",
    description: "Kurze Texteingabe mit akzeptierten Alternativbegriffen und optionaler Groß-/Kleinschreibung.",
    lessonId: L3,
  },
  {
    id: "q-errorCorrection",
    group: "exercise",
    label: "Fehlerkorrektur im Text",
    description: "Fehlerhafte Wörter im Satz anklicken und direkt korrigieren (optional mit Fehleranzahl-Hinweis).",
    lessonId: L3,
  },
  {
    id: "q-numeric",
    group: "exercise",
    label: "Zahlenantwort (exakt & Bereich)",
    description: "Beide Modi enthalten: exakter Wert mit Toleranz/Einheit sowie gültiger Zahlenbereich.",
    lessonId: L3,
  },
  {
    id: "q-imageLabel",
    group: "exercise",
    label: "Bildzuordnung mit Pfeilen",
    description: "Begriffe per Klick oder Drag & Drop mit nummerierten Markern auf einem Bild verbinden.",
    lessonId: L4,
  },
  {
    id: "q-imageHotspot",
    group: "exercise",
    label: "Bildbereich markieren (Hotspots)",
    description: "Rechteckige und kreisförmige Zielbereiche direkt im Bild anklicken.",
    lessonId: L4,
  },
  {
    id: "q-freeText",
    group: "exercise",
    label: "Freitext mit Selbstvergleich",
    description: "Mehrteilige offene Aufgabe mit Musterlösung und Bewertungskriterien zum eigenständigen Abgleich.",
    lessonId: L4,
  },
  // Übergreifende Kursfunktionen
  {
    id: "feat-glossary",
    group: "feature",
    label: "Glossar mit Auto-Popover",
    description: "Definierte Fachbegriffe werden automatisch im Lehrtext klickbar hervorgehoben.",
    lessonId: L1,
  },
  {
    id: "feat-hints",
    group: "feature",
    label: "Tipps & Erklärungen",
    description: "Optionale Hilfestellung vor dem Prüfen und verständliche Auflösung nach der Abgabe.",
    lessonId: L2,
  },
  {
    id: "feat-sequence",
    group: "feature",
    label: "Gemischte Reihenfolge (Sequenz)",
    description: "Info-Blöcke und Übungsfragen können in einer Lektion beliebig abgewechselt werden.",
    lessonId: L2,
  },
  {
    id: "feat-feedback",
    group: "feature",
    label: "Abschluss-Feedback (Evaluation)",
    description: "Freiwilliger Rückmeldebogen am Kursende mit 4-stufiger Skala und Freitextfeldern.",
  },
];
