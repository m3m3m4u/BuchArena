"use client";

import { useState } from "react";
import Link from "next/link";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import type { ExampleFormatEntry } from "@/lib/schreibwerkstatt/domain/example-course";
import { agreementOptions } from "@/lib/schreibwerkstatt/domain/course-evaluation";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { DraftPreview } from "./draft-preview";

const GROUP_HEADINGS: Record<ExampleFormatEntry["group"], string> = {
  content: "Inhaltsblöcke (4 Formate)",
  exercise: "Interaktive Übungsformate (alle 13 Typen)",
  feature: "Übergreifende Kursfunktionen",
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

  const groupedFormats = (["content", "exercise", "feature"] as const).map((group) => ({
    group,
    title: GROUP_HEADINGS[group],
    items: formats.filter((item) => item.group === group),
  }));

  function jumpToLesson(targetLessonId: string) {
    setLessonId(targetLessonId);
    setTab("preview");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="admin-course-preview">
      <div className="account-actions">
        <Link className="underlined-link" href="/schreibwerkstatt/werkstatt">
          ← Zur Kurswerkstatt
        </Link>
        <Link className="underlined-link" href="/schreibwerkstatt">
          Zur Schreibwerkstatt
        </Link>
      </div>

      <header className="admin-preview-header">
        <div className="admin-preview-meta">
          <h1>{draft.title}</h1>
          <div className="admin-preview-badges">
            <span className="admin-status-badge is-draft">Beispielkurs · Nicht buchbar</span>
            <span className="admin-status-badge is-published">Alle 4 Block- &amp; 13 Übungsformate</span>
          </div>
          <p className="muted">{draft.summary}</p>
        </div>
        <Link className="button button-secondary" href="/schreibwerkstatt/werkstatt">
          Zur Kurserstellung →
        </Link>
      </header>

      <p className="admin-preview-notice" role="note">
        <strong>Format-Vorschau (nicht buchbar):</strong> Dieser Beispielkurs erscheint nicht im
        öffentlichen Kursverzeichnis und kann nicht gekauft oder gebucht werden. Du kannst alle
        Lektionen, Glossar-Begriffe, Hinweise und Übungen frei ausprobieren – Antworten und
        Fortschritt bleiben nur lokal in diesem Browser-Tab.
      </p>

      <div className="workshop-view-switch" role="group" aria-label="Ansicht wählen">
        <button type="button" aria-pressed={tab === "preview"} onClick={() => setTab("preview")}>
          Lektionen &amp; Übungen ({draft.lessons.length})
        </button>
        <button type="button" aria-pressed={tab === "details"} onClick={() => setTab("details")}>
          Alle Formate &amp; Kursdetails ({formats.length})
        </button>
      </div>

      {tab === "preview" ? (
        <DraftPreview
          draft={draft}
          lessonId={lessonId}
          selectLesson={setLessonId}
          labels={labels}
          playerLabels={playerLabels}
        />
      ) : (
        <section className="admin-preview-details" aria-label="Enthaltene Formate und Kursdetails">
          <div>
            <h2>Alle enthaltenen Formate im Überblick</h2>
            <p className="muted">
              Klicke bei einem Eintrag auf „Zur Lektion“, um das Format direkt interaktiv auszuprobieren.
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
                          onClick={() => jumpToLesson(item.lessonId!)}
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
            <h2>Kurs-Stammdaten (Beispielwerte)</h2>
            <dl>
              <dt>Preis-Beispiel</dt>
              <dd>29,00 € (nur Darstellung – dieser Beispielkurs ist nicht buchbar)</dd>
              <dt>Sprache</dt>
              <dd>{courseLabels.languages[draft.language] ?? draft.language}</dd>
              <dt>Ausführliche Beschreibung</dt>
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
            <h2>Glossar ({draft.glossary.length} Begriffe)</h2>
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
              <h2>Abschluss-Feedback (Vorschau: {draft.feedbackForm.title})</h2>
              <p className="muted">{draft.feedbackForm.description}</p>
              <p className="muted" style={{ marginTop: "0.5rem" }}>
                Skalenfragen nutzen die 4-stufige Antwortskala:{" "}
                {agreementOptions.map((option) => option.label).join(" · ")}.
              </p>
              <ol style={{ marginTop: "0.75rem" }}>
                {draft.feedbackForm.questions.map((question) => (
                  <li key={question.id} style={{ marginBottom: "0.5rem" }}>
                    <strong>{question.label}</strong>{" "}
                    <span className="muted">
                      ({question.type === "scale" ? "4-stufige Skala" : "Freitext"})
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
