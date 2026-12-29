import { localDraftSchema, type LocalDraft } from "./local-draft";
import { defaultEvaluationForm } from "./course-evaluation";

export const EXAMPLE_DIAGRAM_URL = "/schreibwerkstatt/beispiel/dramaturgie-spannungskurve.png";
export const EXAMPLE_PDF_URL = "/schreibwerkstatt/beispiel/szenen-checkliste.pdf";
export const EXAMPLE_AUDIO_URL = "/schreibwerkstatt/beispiel/hoerprobe-satzrhythmus.mp3";
export const EXAMPLE_VIDEO_URL = "/schreibwerkstatt/beispiel/beispiel-video.mp4";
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
  blockId?: string;
};

const L1 = id(1, 1);
const L2 = id(1, 2);
const L3 = id(1, 3);
const L4 = id(1, 4);

const rawExampleDraft = {
  version: 5 as const,
  language: "de" as const,
  title: "Beispielkurs: So einfach baust du deinen eigenen Kurs",
  summary:
    "Schau dir ganz entspannt an, was dein Kurs alles enthalten kann: Texte, Bilder, Videos, Dateien zum Herunterladen, 13 kleine Mitmach-Übungen und ein Rückmeldebogen am Ende.",
  description:
    "Schön, dass du vorbeischaust!\n\nDieser Beispielkurs ist nur zum Anschauen und Ausprobieren da – niemand kann ihn kaufen oder buchen, und er taucht auch nicht im Kursverzeichnis auf.\n\nDu musst kein Technik-Profi sein, um hier einen eigenen Kurs zu bauen. Klick dich einfach durch die vier kurzen Lektionen und sieh dir an, wie deine Texte, Bilder, Videos, Dateien zum Herunterladen und alle 13 Übungsarten für deine Teilnehmenden später aussehen.",
  targetAudience:
    "Autorinnen und Autoren, die ihr Wissen rund ums Schreiben oder Veröffentlichen teilen möchten – ganz ohne Vorkenntnisse in Technik oder Kursbau.",
  prerequisites:
    "Überhaupt keine. Probier einfach alles aus – deine Antworten bleiben nur in diesem Fenster und werden nirgendwo gespeichert.",
  outcomes: [
    "Sehen, wie einfach Texte, Bilder, Videos, PDFs und Audio-Dateien in einer Lektion aussehen",
    "Alle 13 Übungsarten ganz entspannt selbst einmal durchklicken",
    "Entdecken, wie kleine Worterklärungen und freundliche Tipps beim Lernen helfen",
    "Einen Blick auf den freiwilligen Rückmeldebogen am Ende eines Kurses werfen",
  ],
  priceCents: 2900,
  feedbackForm: defaultEvaluationForm("de"),
  glossary: [
    {
      id: id(90, 1),
      term: "Klappentext",
      definition:
        "Der kurze Text auf der Rückseite eines Buches, der neugierig macht und Lust aufs Lesen weckt.",
    },
    {
      id: id(90, 2),
      term: "Testleser",
      definition:
        "Menschen, die dein Buch noch vor dem Druck lesen und dir ehrlich sagen, was ihnen gefällt und wo es noch hakt.",
    },
    {
      id: id(90, 3),
      term: "Roter Faden",
      definition:
        "Die Hauptidee, die deine Geschichte zusammenhält, damit sich Lesende beim Lesen nicht verlieren.",
    },
    {
      id: id(90, 4),
      term: "Schreibroutine",
      definition:
        "Eine feste kleine Gewohnheit – zum Beispiel jeden Morgen zehn Minuten schreiben, damit dein Buch Stück für Stück wächst.",
    },
  ],
  lessons: [
    // =========================================================================
    // LEKTION 1: Texte, Bilder, Videos & Downloads zeigen
    // =========================================================================
    {
      id: L1,
      title: "1. Texte, Bilder, Videos & Downloads zeigen",
      isPreview: true,
      blocks: [
        {
          id: id(10, 1),
          type: "richText" as const,
          title: "Texte übersichtlich gestalten",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "heading",
                attrs: { level: 2 },
                content: [{ type: "text", text: "Genauso einfach wie in einem normalen Schreibprogramm" }],
              },
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "Deine Texte kannst du ganz vertraut gestalten – mit " },
                  { type: "text", text: "fetter Schrift", marks: [{ type: "bold" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "kursiven Wörtern", marks: [{ type: "italic" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Unterstreichung", marks: [{ type: "underline" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "durchgestrichenem Text", marks: [{ type: "strike" }] },
                  { type: "text", text: ", " },
                  { type: "text", text: "Textmarker", marks: [{ type: "highlight" }] },
                  { type: "text", text: " und " },
                  {
                    type: "text",
                    text: "anklickbaren Links",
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
                    text: "Wenn du schwierige oder besondere Begriffe erklären möchtest, legst du sie einmal in deiner Wortliste an. Danach werden sie im Text automatisch anklickbar – probier es gleich mal bei Klappentext, Testleser, Roter Faden oder Schreibroutine aus.",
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
                        text: "„Du musst kein Technik-Profi sein, um einen tollen Kurs zu geben. Deine Erfahrung und deine eigenen Worte sind das Wichtigste.“",
                      },
                    ],
                  },
                ],
              },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Listen und Schritt-für-Schritt-Anleitungen" }],
              },
              {
                type: "bulletList",
                content: [
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Kurze Absätze machen das Lesen auf Handy und Computer angenehm." }],
                      },
                    ],
                  },
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Mit Stichpunkten behalten deine Teilnehmenden leicht den Überblick." }],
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
                        content: [{ type: "text", text: "Schritt 1: Schreib zuerst einfach auf, was dir am Herzen liegt." }],
                      },
                    ],
                  },
                  {
                    type: "listItem",
                    content: [
                      {
                        type: "paragraph",
                        content: [{ type: "text", text: "Schritt 2: Ergänze ein Bild oder eine kleine Frage, wenn es gut passt." }],
                      },
                    ],
                  },
                ],
              },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Kleine Übersichtstabelle: Wann schreibe ich am besten?" }],
              },
              {
                type: "table",
                content: [
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Tageszeit" }] }],
                      },
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Was oft gut klappt" }] }],
                      },
                      {
                        type: "tableHeader",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Kleiner Tipp" }] }],
                      },
                    ],
                  },
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Morgens" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Neue Seiten schreiben, bevor der Alltag losgeht" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Eine Tasse Tee und 15 Minuten reichen schon" }] }],
                      },
                    ],
                  },
                  {
                    type: "tableRow",
                    content: [
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Abends" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Ideen sammeln oder Szenen in Ruhe überarbeiten" }] }],
                      },
                      {
                        type: "tableCell",
                        content: [{ type: "paragraph", content: [{ type: "text", text: "Handy stummschalten und leise Musik anmachen" }] }],
                      },
                    ],
                  },
                ],
              },
              { type: "horizontalRule" },
              {
                type: "heading",
                attrs: { level: 3 },
                content: [{ type: "text", text: "Ein Bild mitten im Text" }],
              },
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Du kannst auch ganz leicht ein Foto oder eine Grafik direkt zwischen zwei Absätze setzen – so wie hier:",
                  },
                ],
              },
              {
                type: "image",
                attrs: {
                  src: EXAMPLE_DIAGRAM_URL,
                  alt: "Einfache Zeichnung eines Spannungsbogens mit den vier Bereichen A, B, C und D",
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
          title: "Ein einzelnes Bild mit kurzer Erklärung darunter",
          url: EXAMPLE_DIAGRAM_URL,
          alt: "Einfache Zeichnung eines Spannungsbogens mit den vier Bereichen A, B, C und D",
          caption: "Hier passt zum Beispiel ein Foto von deinem Schreibtisch, eine kleine Skizze oder dein Buchcover hin – mit einem kurzen Satz darunter.",
        },
        {
          id: id(10, 3),
          type: "video" as const,
          title: "Ein eigenes Video direkt im Kurs abspielen (MP4)",
          url: EXAMPLE_VIDEO_URL,
          transcript:
            "Eigene Videos im Format MP4 oder WebM kannst du direkt hochladen. Sie laufen sofort hier im Kursplayer – ganz ohne YouTube und ohne extra Klick für den Datenschutz. Darunter kannst du den Inhalt jederzeit kurz zum Nachlesen aufschreiben.",
          durationSeconds: 6,
        },
        {
          id: id(10, 6),
          type: "video" as const,
          title: "Ein YouTube-Video einbinden",
          url: EXAMPLE_YOUTUBE_URL,
          transcript:
            "Auch YouTube-Videos kannst du ganz einfach per Link einbinden. Aus Datenschutzgründen starten sie erst nach einem Klick – danach merkt sich der Kurs auf Wunsch sogar die Stelle, an der du pausiert hast. Und darunter ist wieder Platz für deinen Text zum Nachlesen.",
          durationSeconds: 596,
        },
        {
          id: id(10, 4),
          type: "pdf" as const,
          title: "Eine Checkliste oder ein Arbeitsblatt zum Herunterladen",
          url: EXAMPLE_PDF_URL,
          fileName: "szenen-checkliste.pdf",
          mimeType: "application/pdf",
          description:
            "Arbeitsblätter, Checklisten oder Vorlagen lassen sich direkt zum Öffnen und Ausdrucken anhängen – egal ob als PDF, Word-Datei oder Excel-Tabelle.",
        },
        {
          id: id(10, 5),
          type: "pdf" as const,
          title: "Eine kurze Sprachnachricht oder Hörprobe",
          url: EXAMPLE_AUDIO_URL,
          fileName: "hoerprobe-satzrhythmus.mp3",
          mimeType: "audio/mpeg",
          description:
            "Perfekt für eine kurze Begrüßung mit deiner Stimme, ein vorgelesenes Textbeispiel oder eine kleine Entspannungsübung zwischendurch.",
        },
      ],
      questions: [],
    },

    // =========================================================================
    // LEKTION 2: Spielerische Quiz-Fragen zum Anklicken & Sortieren
    // =========================================================================
    {
      id: L2,
      title: "2. Spielerische Quiz-Fragen zum Anklicken & Sortieren",
      isPreview: false,
      blocks: [
        {
          id: id(20, 1),
          type: "richText" as const,
          title: "Was dich in dieser Lektion erwartet",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Übungen machen deinen Kurs lebendig – und keine Sorge: Es ist überhaupt nicht schlimm, mal danebenzuliegen. Hier kannst du sechs verschiedene Frage-Arten einfach durchklicken. Wenn du möchtest, kannst du jeder Frage auch einen kleinen Tipp und eine nette Erklärung dazuschreiben.",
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
          prompt: "Eine Antwort wählen: Wofür ist der Klappentext auf der Rückseite deines Buches da?",
          hint: "Stell dir jemanden in der Buchhandlung vor, der dein Buch kurz umdreht.",
          explanation:
            "Genau! Ein guter Klappentext macht neugierig auf deine Geschichte, ohne schon das Ende zu verraten.",
          shuffleOptions: true,
          options: [
            { id: id(22, 1), text: "Er macht neugierig und gibt einen kurzen Einblick ins Buch." },
            { id: id(22, 2), text: "Er verrät gleich die allerletzte Seite." },
            { id: id(22, 3), text: "Dort stehen nur die Seitenzahlen aller Kapitel." },
            { id: id(22, 4), text: "Er ersetzt das Inhaltsverzeichnis." },
          ],
          correctOptionIds: [id(22, 1)],
        },
        // 2. multipleChoice (inkl. Audio & Bildkarte)
        {
          id: id(21, 2),
          type: "multipleChoice" as const,
          prompt: "Mehrere Antworten wählen: Was hilft dir wirklich, wenn es beim Schreiben mal stockt?",
          hint: "Hier stimmen gleich drei Dinge. Du kannst zu Fragen oder einzelnen Antworten auch ein Bild oder eine kleine Tonaufnahme dazu hängen.",
          explanation:
            "Eine kurze Pause, ein kleiner Spaziergang oder einfach drauflosschreiben ohne Perfektionsdruck helfen fast immer weiter.",
          media: {
            type: "audio" as const,
            url: EXAMPLE_AUDIO_URL,
            alt: "Kurzer Klang als Beispiel für eine kleine Tonaufnahme an einer Frage",
          },
          shuffleOptions: false,
          options: [
            {
              id: id(23, 1),
              text: "Ein kleiner Spaziergang an der frischen Luft",
              media: {
                type: "image" as const,
                url: EXAMPLE_DIAGRAM_URL,
                alt: "Beispielbild an einer Antwortmöglichkeit",
              },
            },
            { id: id(23, 2), text: "Sich selbst erlauben, erst mal unperfekt zu schreiben" },
            { id: id(23, 3), text: "Kurz an einer leichteren Stelle weiterschreiben" },
            { id: id(23, 4), text: "Sich selbst unter Druck setzen und ärgern" },
          ],
          correctOptionIds: [id(23, 1), id(23, 2), id(23, 3)],
        },
        // 3. trueFalse
        {
          id: id(21, 3),
          type: "trueFalse" as const,
          prompt: "Wahr oder falsch: Stimmst du diesen Aussagen rund ums Bücherschreiben zu?",
          hint: "Lies einfach jede Zeile in Ruhe durch und entscheide dich für „Wahr“ oder „Falsch“.",
          explanation:
            "Niemand schreibt beim ersten Versuch ein fertiges Buch – und Pausen gehören genauso dazu wie das Schreiben selbst.",
          statements: [
            { id: id(24, 1), text: "Die allererste Fassung darf ruhig noch unperfekt sein.", answer: true },
            { id: id(24, 2), text: "Man muss mindestens acht Stunden am Stück schreiben, sonst zählt es nicht.", answer: false },
            { id: id(24, 3), text: "Testleser können helfen, kleine Unklarheiten früh zu entdecken.", answer: true },
          ],
        },
        // 4. sort
        {
          id: id(21, 4),
          type: "sort" as const,
          prompt: "In die richtige Reihenfolge bringen: Wie entsteht ein Buch Schritt für Schritt?",
          hint: "Fang ganz am Anfang bei der Idee an und hör beim fertigen Buch auf.",
          explanation:
            "Erst kommt die Idee, dann das Schreiben, danach das Überarbeiten mit Feedback – und schließlich die Veröffentlichung.",
          items: [
            { id: id(25, 1), text: "Eine erste Idee sammeln" },
            { id: id(25, 2), text: "Die erste Fassung schreiben" },
            { id: id(25, 3), text: "Überarbeiten und Probe lesen lassen" },
            { id: id(25, 4), text: "Das fertige Buch veröffentlichen" },
          ],
        },
        // 5. match
        {
          id: id(21, 5),
          type: "match" as const,
          prompt: "Zusammenpassende Paare finden: Was gehört wozu?",
          hint: "Schau kurz auf die Begriffe links und such rechts die passende Beschreibung.",
          explanation:
            "Buchcover, Klappentext, Kapitel und Danksagung hat fast jedes Buch – jetzt passen alle vier Paare perfekt zusammen.",
          pairs: [
            { id: id(26, 1), left: "Buchcover", right: "Das Gesicht des Buches auf der Vorderseite" },
            { id: id(26, 2), left: "Klappentext", right: "Kurzer Text auf der Rückseite, der Lust aufs Lesen macht" },
            { id: id(26, 3), left: "Kapitel", right: "Die Abschnitte, in die eine Geschichte unterteilt ist" },
            { id: id(26, 4), left: "Danksagung", right: "Ein liebes Dankeschön an alle, die geholfen haben" },
          ],
        },
        // 6. categorize
        {
          id: id(21, 6),
          type: "categorize" as const,
          prompt: "In Spalten einordnen: Was machst du beim Schreiben – und was eher vor der Veröffentlichung?",
          hint: "Bei einer Zeile passen sogar beide Spalten! Du darfst dort beide ankreuzen.",
          explanation:
            "Neue Szenen schreibt man natürlich während des Entstehens; Buchcover aussuchen und Klappentext prüfen kommen vor dem Erscheinen. Pausen machen und durchatmen hilft in beiden Phasen!",
          categories: [
            { id: id(27, 1), text: "Beim Schreiben" },
            { id: id(27, 2), text: "Vor der Veröffentlichung" },
          ],
          items: [
            { id: id(28, 1), text: "Die erste Rohfassung eines Kapitels tippen", categoryIds: [id(27, 1)] },
            { id: id(28, 2), text: "Das fertige Buchcover aussuchen", categoryIds: [id(27, 2)] },
            { id: id(28, 3), text: "Den Klappentext noch einmal Korrektur lesen", categoryIds: [id(27, 2)] },
            { id: id(28, 4), text: "Zwischendurch eine Pause machen (passt zu beidem)", categoryIds: [id(27, 1), id(27, 2)] },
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
    // LEKTION 3: Lückentexte, kurze Antworten & kleine Schätzfragen
    // =========================================================================
    {
      id: L3,
      title: "3. Lückentexte, kurze Antworten & kleine Schätzfragen",
      isPreview: false,
      blocks: [
        {
          id: id(30, 1),
          type: "richText" as const,
          title: "Kurz hineingeschaut",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Hier kannst du noch fünf weitere Übungsarten testen: zwei Lückentexte (einmal zum Anklicken aus einer Wortliste und einmal zum Selbst-Eintippen), eine kurze Textantwort, einen Satz mit zwei kleinen Tippfehlern und zwei einfache Zahlenfragen.",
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
          prompt: "Lückentext zum Anklicken: Such die passenden Wörter aus der Liste heraus.",
          hint: "Zwei Wörter in der Liste passen überhaupt nicht hinein – lass dich davon nicht ärgern.",
          explanation:
            "Richtig! Erst zieht das Buchcover den Blick an, dann überzeugt der Klappentext – und schon fängt man an zu lesen.",
          inputMode: "bank" as const,
          text: "Im Buchladen fällt zuerst das [[Buchcover]] ins Auge. Danach dreht man das Buch um, überfliegt den [[Klappentext]] – und möchte es sofort [[lesen]].",
          distractors: ["weglegen", "Kassenbon"],
        },
        // 7b. cloze (text input + multiple items + alternatives)
        {
          id: id(31, 2),
          type: "cloze" as const,
          prompt: "Lückentext zum Selbst-Eintippen: Ergänze das fehlende Wort in beiden Sätzen.",
          hint: "Groß- und Kleinschreibung ist egal – auch passende andere Wörter zählen als richtig.",
          explanation:
            "Wenn du solche Fragen selbst baust, kannst du ganz einfach mehrere gültige Wörter erlauben (zum Beispiel „Ende“ und „Schluss“).",
          inputMode: "text" as const,
          caseSensitive: false,
          text: "",
          items: [
            {
              id: id(32, 1),
              prompt: "Satz 1",
              text: "Ein guter Klappentext verrät noch nicht das [[Ende|Schluss]] der Geschichte.",
            },
            {
              id: id(32, 2),
              prompt: "Satz 2",
              text: "Bevor ein Buch erscheint, lesen es oft liebe [[Testleser|Probeleser]] einmal durch.",
            },
          ],
        },
        // 8. shortAnswer
        {
          id: id(31, 3),
          type: "shortAnswer" as const,
          prompt: "Kurze Antwort eintippen: Wie heißt unsere Buch-Gemeinschaft, auf der du gerade bist?",
          hint: "Schau einfach ganz leicht nach oben – der Name fängt mit „Buch“ an.",
          explanation:
            "Richtig, BuchArena! Bei solchen Fragen kannst du auch verschiedene Schreibweisen gelten lassen.",
          answer: "BuchArena",
          alternatives: ["Buch Arena", "bucharena.org"],
          caseSensitive: false,
        },
        // 9. errorCorrection
        {
          id: id(31, 4),
          type: "errorCorrection" as const,
          prompt: "Tippfehler finden: Klick die beiden falsch geschriebenen Wörter an und verbessere sie.",
          hint: "Schau einmal auf die Großschreibung beim „Tagebuch“ und auf das doppelte „n“ bei „begann“.",
          explanation:
            "So sieht der Satz richtig aus: „Sie öffnete das Tagebuch und begann sofort zu schreiben.“",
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
          prompt: "Kleine Rechenfrage: Du schreibst an 5 Tagen jeweils 2 Seiten. Wie viele Seiten hast du am Ende der Woche?",
          hint: "5 mal 2 – und schreib die Einheit „Seiten“ dazu.",
          explanation: "5 × 2 = 10 Seiten. Kleine Schritte summieren sich schneller, als man denkt!",
          answer: 10,
          tolerance: 0,
          unit: "Seiten",
          unitAliases: ["Seite"],
        },
        // 10b. numeric (range)
        {
          id: id(31, 6),
          type: "numeric" as const,
          mode: "range" as const,
          prompt: "Kleine Schätzfrage: Wie viele Minuten am Tag sind ein schöner Start für eine kleine Schreibroutine? (Zwischen 10 und 30 Minuten)",
          hint: "Gib einfach irgendeine Zahl zwischen 10 und 30 mit „Minuten“ ein.",
          explanation:
            "Hier gilt jede Antwort zwischen 10 und 30 Minuten als richtig – praktisch für Schätzfragen oder Empfehlungen.",
          answer: null,
          tolerance: 0,
          min: 10,
          max: 30,
          unit: "Minuten",
          unitAliases: ["Minute", "Min"],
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
    // LEKTION 4: Bilder zum Mitmachen & freie Schreibübungen
    // =========================================================================
    {
      id: L4,
      title: "4. Bilder zum Mitmachen & freie Schreibübungen",
      isPreview: false,
      blocks: [
        {
          id: id(40, 1),
          type: "richText" as const,
          title: "Zum Abschluss noch drei schöne Übungsarten",
          document: {
            type: "doc" as const,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "Hier verbinden deine Teilnehmenden Wörter mit einem Bild, klicken direkt die richtige Stelle auf einer Grafik an und schreiben am Ende ein paar eigene Sätze. Danach können sie ihre eigene Idee ganz entspannt mit deinem Beispiel vergleichen.",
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
          prompt: "Wörter auf einem Bild zuordnen: Verbinde die vier Begriffe mit den passenden Punkten 1 bis 4.",
          hint: "Klick einfach rechts auf einen Begriff und danach auf die passende Zahl im Bild – oder zieh ihn mit der Maus hin.",
          explanation:
            "Punkt 1 (A): Anfang & Einstieg · Punkt 2 (B): Spannung baut sich auf · Punkt 3 (C): Höhepunkt · Punkt 4 (D): Ausklang & Ende.",
          media: {
            type: "image" as const,
            url: EXAMPLE_DIAGRAM_URL,
            alt: "Einfache Kurve einer Geschichte mit den vier Bereichen A, B, C und D",
          },
          markers: [
            { id: id(42, 1), x: 15, y: 66.1, label: "Anfang & Einstieg" },
            { id: id(42, 2), x: 41, y: 46.8, label: "Spannung baut sich auf" },
            { id: id(42, 3), x: 66, y: 28.2, label: "Höhepunkt" },
            { id: id(42, 4), x: 85.5, y: 60.5, label: "Ausklang & Ende" },
          ],
        },
        // 12. imageHotspot
        {
          id: id(41, 2),
          type: "imageHotspot" as const,
          prompt: "Stellen auf einem Bild anklicken: Tippe oder klicke nacheinander auf die gesuchten Felder.",
          hint: "Folge einfach dem kleinen Satz über dem Bild – du kannst nichts falsch machen.",
          explanation:
            "Der Anfang liegt links in Feld A, der Höhepunkt ganz oben in Feld C und das Ende rechts in Feld D.",
          media: {
            type: "image" as const,
            url: EXAMPLE_DIAGRAM_URL,
            alt: "Einfache Kurve einer Geschichte mit den vier Bereichen A, B, C und D zum Anklicken",
          },
          areas: [
            {
              id: id(43, 1),
              shape: "rect" as const,
              x: 15,
              y: 66.1,
              width: 16,
              height: 16,
              prompt: "Klicke auf Feld A: Hier fängt die Geschichte an.",
            },
            {
              id: id(43, 2),
              shape: "circle" as const,
              x: 66,
              y: 28.2,
              width: 18,
              height: 18,
              prompt: "Klicke auf Feld C: Hier ist es am spannendsten (Höhepunkt).",
            },
            {
              id: id(43, 3),
              shape: "rect" as const,
              x: 85.5,
              y: 60.5,
              width: 16,
              height: 16,
              prompt: "Klicke auf Feld D: Hier klingt die Geschichte aus.",
            },
          ],
        },
        // 13. freeText (mit Teilfragen, Beispieltext & einfachen Hinweisen)
        {
          id: id(41, 3),
          type: "freeText" as const,
          prompt: "Eigene Sätze schreiben: Probier aus, wie schön offene Schreibaufgaben mit kleinem Beispiel zum Vergleichen sind.",
          hint: "Es gibt hier kein „richtig“ oder „falsch“ – schreib einfach drauf los, so wie es sich für dich stimmig anfühlt.",
          explanation:
            "Nach dem Klick auf „Vergleichen“ zeigst du deinen Teilnehmenden deinen eigenen Beispielsatz und ein paar freundliche Hinweise, worauf sie achten können.",
          sampleAnswer:
            "Schon morgens vor dem ersten Kaffee lag das kleine Notizbuch neben der Tasse. Ein einziger Satz stand schon da – und plötzlich wollte sie unbedingt wissen, wie es weitergeht.",
          criteria:
            "Klingt es nach dir? Macht dein eigener Satz neugierig auf mehr? Mehr braucht es gar nicht.",
          subQuestions: [
            {
              id: id(44, 1),
              prompt: "Kleine Übung A: Schreib in ein oder zwei Sätzen, wo du dich beim Schreiben am wohlsten fühlst.",
              sampleAnswer:
                "Am liebsten sitze ich mit einer warmen Tasse Tee am Küchentisch, wenn es draußen noch still ist und das Licht langsam ins Zimmer fällt.",
              criteria: "Ein kleines Detail aus deiner Umgebung (z. B. Geräusch, Licht oder Getränk) macht die Beschreibung lebendig.",
            },
            {
              id: id(44, 2),
              prompt: "Kleine Übung B: Wovon könnte dein allererstes Buch- oder Kurskapitel handeln?",
              sampleAnswer:
                "Im ersten Kapitel erzähle ich kurz, warum ich selbst mit dem Schreiben angefangen habe – und wie du heute einfach loslegst.",
              criteria: "Kurz und verständlich auf den Punkt gebracht: Was nehmen deine Lesenden daraus mit?",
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
  // Inhalte zeigen (5 Möglichkeiten)
  {
    id: "block-richText",
    group: "content",
    label: "Texte gestalten",
    description: "Überschriften, fett oder kursiv, Markierungen, Listen, kleine Tabellen, Zitate, Bilder mitten im Text und Links – so einfach wie in Word.",
    lessonId: L1,
    blockId: id(10, 1),
  },
  {
    id: "block-image",
    group: "content",
    label: "Einzelnes Bild zeigen",
    description: "Ein Foto, eine Zeichnung oder dein Buchcover mit einer kurzen Erklärung darunter.",
    lessonId: L1,
    blockId: id(10, 2),
  },
  {
    id: "block-video",
    group: "content",
    label: "Eigenes Video direkt einbinden (MP4/WebM)",
    description: "Ein eigenes Video hochladen und sofort im Kursplayer abspielen – ohne YouTube, inklusive Text zum Nachlesen darunter.",
    lessonId: L1,
    blockId: id(10, 3),
  },
  {
    id: "block-video-youtube",
    group: "content",
    label: "YouTube-Video einbinden",
    description: "Einfach einen YouTube-Link einfügen – startet datenschutzfreundlich erst nach einem Klick, inklusive Text zum Nachlesen darunter.",
    lessonId: L1,
    blockId: id(10, 6),
  },
  {
    id: "block-pdf",
    group: "content",
    label: "Downloads & Hörproben",
    description: "Checklisten und Arbeitsblätter (PDF, Word usw.) zum Herunterladen oder eine kleine Sprachnachricht zum Anhören.",
    lessonId: L1,
    blockId: id(10, 4),
  },
  // Übungen zum Mitmachen (alle 13 Arten)
  {
    id: "q-singleChoice",
    group: "exercise",
    label: "Auswahlfrage (eine richtige Antwort)",
    description: "Eine Antwort anklicken – auf Wunsch auch mit gemischter Reihenfolge, Bild oder Ton.",
    lessonId: L2,
  },
  {
    id: "q-multipleChoice",
    group: "exercise",
    label: "Auswahlfrage (mehrere richtige Antworten)",
    description: "Mehrere passende Antworten ankreuzen – hier mit kleiner Hörprobe und Beispielbild.",
    lessonId: L2,
  },
  {
    id: "q-trueFalse",
    group: "exercise",
    label: "Wahr oder falsch",
    description: "Mehrere kurze Aussagen Zeile für Zeile mit „Wahr“ oder „Falsch“ bewerten.",
    lessonId: L2,
  },
  {
    id: "q-sort",
    group: "exercise",
    label: "In die richtige Reihenfolge bringen",
    description: "Kärtchen ganz einfach in die passende Abfolge verschieben.",
    lessonId: L2,
  },
  {
    id: "q-match",
    group: "exercise",
    label: "Zusammenpassende Paare finden",
    description: "Je zwei Begriffe oder kurze Sätze einander zuordnen.",
    lessonId: L2,
  },
  {
    id: "q-categorize",
    group: "exercise",
    label: "In Spalten einordnen",
    description: "Einträge in die passende Spalte einsortieren – auf Wunsch auch in mehrere gleichzeitig.",
    lessonId: L2,
  },
  {
    id: "q-cloze",
    group: "exercise",
    label: "Lückentext (anklicken oder eintippen)",
    description: "Beide Varianten sind dabei: Wörter aus einer Liste auswählen oder selbst in die Lücke tippen.",
    lessonId: L3,
  },
  {
    id: "q-shortAnswer",
    group: "exercise",
    label: "Kurze Antwort eintippen",
    description: "Ein kurzes Wort oder einen Namen eingeben – du kannst auch ähnliche richtige Antworten erlauben.",
    lessonId: L3,
  },
  {
    id: "q-errorCorrection",
    group: "exercise",
    label: "Tippfehler im Satz finden",
    description: "Das falsche Wort im Satz anklicken und gleich richtig eintippen.",
    lessonId: L3,
  },
  {
    id: "q-numeric",
    group: "exercise",
    label: "Kleine Rechen- oder Schätzfrage",
    description: "Entweder eine genaue Zahl oder ein passender Bereich – zum Beispiel „zwischen 10 und 30 Minuten“.",
    lessonId: L3,
  },
  {
    id: "q-imageLabel",
    group: "exercise",
    label: "Wörter auf einem Bild zuordnen",
    description: "Begriffe anklicken oder ziehen und mit den passenden Punkten auf einem Bild verbinden.",
    lessonId: L4,
  },
  {
    id: "q-imageHotspot",
    group: "exercise",
    label: "Stellen auf einem Bild anklicken",
    description: "Einfach direkt auf die gesuchte Stelle im Bild tippen oder klicken.",
    lessonId: L4,
  },
  {
    id: "q-freeText",
    group: "exercise",
    label: "Eigene Sätze schreiben (mit Beispiel)",
    description: "Offene Schreibübung, bei der Teilnehmende ihre Idee am Ende mit deinem Beispiel vergleichen können.",
    lessonId: L4,
  },
  // Praktische Extras
  {
    id: "feat-glossary",
    group: "feature",
    label: "Worterklärungen zum Anklicken",
    description: "Einmal kurz erklärt, tauchen die Begriffe automatisch anklickbar in deinen Texten auf.",
    lessonId: L1,
  },
  {
    id: "feat-hints",
    group: "feature",
    label: "Freundliche Tipps & Erklärungen",
    description: "Wenn du möchtest, kannst du jeder Frage einen kleinen Hinweis vorab und eine liebe Erklärung danach mitgeben.",
    lessonId: L2,
  },
  {
    id: "feat-sequence",
    group: "feature",
    label: "Text und Übungen frei mischen",
    description: "Du kannst kleine Erklärungen und Fragen in genau der Reihenfolge anordnen, die zu deinem Kurs passt.",
    lessonId: L2,
  },
  {
    id: "feat-feedback",
    group: "feature",
    label: "Rückmeldebogen am Kursende",
    description: "Am Schluss können dir deine Teilnehmenden ganz freiwillig schreiben, wie ihnen der Kurs gefallen hat.",
  },
];
