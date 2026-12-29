"use client";

import { useState } from "react";
import Link from "next/link";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import type { ExampleFormatEntry } from "@/lib/schreibwerkstatt/domain/example-course";
import { agreementOptions } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { DraftPreview } from "./draft-preview";

const GROUP_HEADINGS: Record<ExampleFormatEntry["group"], string> = {
  content: "Inhalte zeigen (5 Möglichkeiten)",
  exercise: "Übungen zum Mitmachen (alle 13 Arten)",
  feature: "Praktische Extras",
};

export function ExampleCourseViewer({
  draft,
  formats,
  labels,
  playerLabels,
  courseLabels,
}: {
  draft: LocalDraft;
  formats: ExampleFormatEntry[];
  labels: Dictionary["workshop"];
  playerLabels: Dictionary["player"];
  courseLabels: Dictionary["course"];
}) {
  const [tab, setTab] = useState<"preview" | "details">("preview");
  const [lessonId, setLessonId] = useState<string | undefined>(draft.lessons[0]?.id);
  const [blockId, setBlockId] = useState<string | undefined>(undefined);

  const groupedFormats = (["content", "exercise", "feature"] as const).map((group) => ({
    group,
    title: GROUP_HEADINGS[group],
    items: formats.filter((item) => item.group === group),
  }));

  function jumpToLesson(targetLessonId: string, targetBlockId?: string) {
    setLessonId(targetLessonId);
    setBlockId(targetBlockId);
    setTab("preview");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="admin-course-preview">
      <div className="study-toolbar">
        <div className="study-toolbar-actions">
          <Link className="back-link" href="/schreibwerkstatt/werkstatt">
            ← Zur Kurswerkstatt
          </Link>
          <span className="admin-status-badge is-draft">Beispielkurs · Nicht buchbar</span>
        </div>
        <div className="workshop-view-switch" role="group" aria-label="Ansicht wählen">
          <button type="button" aria-pressed={tab === "preview"} onClick={() => setTab("preview")}>
            Lektionen &amp; Übungen ({draft.lessons.length})
          </button>
          <button type="button" aria-pressed={tab === "details"} onClick={() => setTab("details")}>
            Alle Formate &amp; Details ({formats.length})
          </button>
        </div>
      </div>

      {tab === "preview" ? (
        <DraftPreview
          draft={draft}
          lessonId={lessonId}
          initialBlockId={blockId}
          selectLesson={(nextId) => {
            setLessonId(nextId);
            setBlockId(undefined);
          }}
          labels={labels}
          playerLabels={playerLabels}
        />
      ) : (
        <section className="admin-preview-details" aria-label="Enthaltene Formate und Kursdetails">
          <p className="admin-preview-notice" role="note">
            <strong>Nur zum Anschauen (nicht buchbar):</strong> Dieser Beispielkurs erscheint nicht im
            Kursverzeichnis und kann nicht gekauft werden. Probier hier ganz entspannt alle
            Lektionen, Worterklärungen, Tipps und Übungen aus – deine Antworten bleiben nur in diesem
            Fenster.
          </p>
          <div>
            <h2>Alles, was du in deinen Kurs einbauen kannst</h2>
            <p className="muted">
              Klick bei einem Eintrag auf „Zur Lektion“, um es gleich selbst auszuprobieren.
            </p>
            {groupedFormats.map(({ group, title, items }) => (
              <div key={group} style={{ marginTop: "1.25rem" }}>
                <h3>{title}</h3>
                <ul>
                  {items.map((item) => (
                    <li key={item.id} style={{ marginBottom: "0.5rem" }}>
                      <strong>{item.label}:</strong> {item.description}{" "}
                      {item.lessonId && (
                        <button
                          type="button"
                          className="text-button underlined-link"
                          onClick={() => jumpToLesson(item.lessonId!, item.blockId)}
                        >
                          Zur Lektion →
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div>
            <h2>Beispiel-Angaben für die Kursseite</h2>
            <dl>
              <dt>Preis-Beispiel</dt>
              <dd>29,00 € (nur als Beispiel – dieser Kurs kann nicht gebucht werden)</dd>
              <dt>Sprache</dt>
              <dd>{courseLabels.languages[draft.language] ?? draft.language}</dd>
              <dt>Beschreibung</dt>
              <dd className="preserve-lines">{draft.description || "–"}</dd>
              {draft.targetAudience && (
                <>
                  <dt>{courseLabels.targetAudience}</dt>
                  <dd className="preserve-lines">{draft.targetAudience}</dd>
                </>
              )}
              {draft.prerequisites && (
                <>
                  <dt>{courseLabels.prerequisites}</dt>
                  <dd className="preserve-lines">{draft.prerequisites}</dd>
                </>
              )}
              {(draft.outcomes?.length ?? 0) > 0 && (
                <>
                  <dt>{courseLabels.outcomes}</dt>
                  <dd>
                    <ul>
                      {draft.outcomes!.map((outcome) => (
                        <li key={outcome}>{outcome}</li>
                      ))}
                    </ul>
                  </dd>
                </>
              )}
            </dl>
          </div>

          <div>
            <h2>Worterklärungen ({draft.glossary.length} Begriffe)</h2>
            <dl>
              {draft.glossary.map((entry) => (
                <div key={entry.id} style={{ marginBottom: "0.75rem" }}>
                  <dt>
                    <strong>{entry.term}</strong>
                  </dt>
                  <dd>{entry.definition}</dd>
                </div>
              ))}
            </dl>
          </div>

          {draft.feedbackForm?.enabled && (
            <div>
              <h2>Rückmeldebogen am Kursende (Vorschau: {draft.feedbackForm.title})</h2>
              <p className="muted">{draft.feedbackForm.description}</p>
              <p className="muted" style={{ marginTop: "0.5rem" }}>
                Bei den Bewertungsfragen gibt es diese vier Stufen:{" "}
                {agreementOptions.map((option) => option.label).join(" · ")}.
              </p>
              <ol style={{ marginTop: "0.75rem" }}>
                {draft.feedbackForm.questions.map((question) => (
                  <li key={question.id} style={{ marginBottom: "0.5rem" }}>
                    <strong>{question.label}</strong>{" "}
                    <span className="muted">
                      ({question.type === "scale" ? "zum Ankreuzen" : "eigene Antwort"})
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
