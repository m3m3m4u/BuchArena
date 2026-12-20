"use client";

import { useState } from "react";
import Link from "next/link";
import type { AdminCoursePreviewData } from "@/lib/schreibwerkstatt/db/admin";
import { publicationIssues, type PublicationIssue } from "@/lib/schreibwerkstatt/domain/publication";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { formatMoney } from "@/lib/schreibwerkstatt/i18n/config";
import { coverImageLoader } from "@/lib/schreibwerkstatt/domain/image-variant";
import { DraftPreview } from "./draft-preview";

const STATUS_LABELS: Record<AdminCoursePreviewData["status"], string> = {
  draft: "Entwurf (nicht veröffentlicht)",
  published: "Veröffentlicht",
  archived: "Zurückgezogen",
};

function formatIssue(
  issue: PublicationIssue,
  labels: Dictionary["account"]["publication"]["issues"],
): string {
  const template = labels[issue.code];
  return template
    .replace("{lesson}", String(issue.lesson ?? ""))
    .replace("{question}", String(issue.question ?? ""));
}

export function AdminCoursePreview({
  course,
  labels,
  playerLabels,
  courseLabels,
  publicationIssueLabels,
}: {
  course: AdminCoursePreviewData;
  labels: Dictionary["workshop"];
  playerLabels: Dictionary["player"];
  courseLabels: Dictionary["course"];
  publicationIssueLabels: Dictionary["account"]["publication"]["issues"];
}) {
  const [tab, setTab] = useState<"preview" | "details">("preview");
  const [lessonId, setLessonId] = useState<string | undefined>(course.draft.lessons[0]?.id);
  const issues = publicationIssues(course.draft);
  const priceLabel =
    course.draft.priceCents === undefined
      ? "Noch nicht festgelegt"
      : course.draft.priceCents === 0
        ? "Kostenlos"
        : formatMoney(course.draft.priceCents, "de");

  return (
    <div className="admin-course-preview">
      <div>
        <Link className="underlined-link" href="/admin/schreibwerkstatt">
          ← Zurück zur Admin-Übersicht
        </Link>
      </div>

      <header className="admin-preview-header">
        <div className="admin-preview-meta">
          <h1>{course.draft.title || "Unbenannter Kurs"}</h1>
          <div className="admin-preview-badges">
            <span className={`admin-status-badge is-${course.status}`}>
              {STATUS_LABELS[course.status]}
            </span>
            {course.disabled && (
              <span className="admin-status-badge is-disabled">Deaktiviert</span>
            )}
            {course.deleted && (
              <span className="admin-status-badge is-archived">Im Papierkorb</span>
            )}
            {course.hasUnpublishedChanges && (
              <span className="admin-status-badge is-draft">Unveröffentlichte Änderungen</span>
            )}
          </div>
          <p className="muted">
            Anbieter: <strong>{course.ownerName}</strong>
            {course.ownerEmail ? ` (${course.ownerEmail})` : ""} · Revision {course.revision} · Zuletzt geändert:{" "}
            {new Date(course.updatedAt).toLocaleString("de-AT")}
          </p>
        </div>
        {course.slug && course.status === "published" && !course.disabled && (
          <Link
            className="button button-secondary"
            href={`/schreibwerkstatt/kurse/${course.slug}`}
            prefetch={false}
          >
            Öffentliche Seite ansehen ↗
          </Link>
        )}
      </header>

      <p className="admin-preview-notice" role="note">
        <strong>Admin-Vorschau (schreibgeschützt):</strong> Hier siehst du den aktuellen gespeicherten Kursentwurf – auch wenn er noch nicht veröffentlicht ist. Testantworten und Fortschritt werden nur lokal in diesem Tab angezeigt und nicht gespeichert.
      </p>

      <div className="workshop-view-switch" role="group" aria-label="Ansicht wählen">
        <button type="button" aria-pressed={tab === "preview"} onClick={() => setTab("preview")}>
          Lektionen &amp; Vorschau ({course.draft.lessons.length})
        </button>
        <button type="button" aria-pressed={tab === "details"} onClick={() => setTab("details")}>
          Kursdetails &amp; Prüfliste {issues.length > 0 ? `(${issues.length})` : "(OK)"}
        </button>
      </div>

      {tab === "preview" ? (
        <DraftPreview
          draft={course.draft}
          lessonId={lessonId}
          selectLesson={setLessonId}
          labels={labels}
          playerLabels={playerLabels}
        />
      ) : (
        <section className="admin-preview-details" aria-label="Kursdetails und Veröffentlichungsprüfung">
          <div>
            <h2>Veröffentlichungsprüfung</h2>
            {issues.length === 0 ? (
              <p className="muted">Keine offenen Hinweise – alle Pflichtangaben für eine Veröffentlichung sind vollständig.</p>
            ) : (
              <ul>
                {issues.map((issue, index) => (
                  <li key={`${issue.code}-${issue.lesson ?? 0}-${issue.question ?? 0}-${index}`}>
                    {formatIssue(issue, publicationIssueLabels)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {course.draft.coverMediaId && (() => {
            const coverSrc = `/api/schreibwerkstatt/media/${course.draft.coverMediaId}`;
            return (
              <div>
                <h2>Titelbild</h2>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  className="admin-preview-cover"
                  src={coverImageLoader({ src: coverSrc, width: 960 })}
                  srcSet={[480, 800, 960, 1280].map((w) => `${coverImageLoader({ src: coverSrc, width: w })} ${w}w`).join(", ")}
                  sizes="(max-width: 46rem) calc(100vw - 2.5rem), 448px"
                  loading="lazy"
                  decoding="async"
                  alt={course.draft.title || "Kurstitelbild"}
                />
              </div>
            );
          })()}

          <div>
            <h2>Stammdaten</h2>
            <dl>
              <dt>Preis</dt>
              <dd>{priceLabel}</dd>
              <dt>Sprache</dt>
              <dd>{courseLabels.languages[course.draft.language] ?? course.draft.language}</dd>
              {course.category && (
                <>
                  <dt>Themenbereich</dt>
                  <dd>{course.category}</dd>
                </>
              )}
              <dt>Kurzbeschreibung</dt>
              <dd className="preserve-lines">{course.draft.summary || "–"}</dd>
              <dt>Ausführliche Beschreibung</dt>
              <dd className="preserve-lines">{course.draft.description || "–"}</dd>
              {course.draft.targetAudience && (
                <>
                  <dt>{courseLabels.targetAudience}</dt>
                  <dd className="preserve-lines">{course.draft.targetAudience}</dd>
                </>
              )}
              {course.draft.prerequisites && (
                <>
                  <dt>{courseLabels.prerequisites}</dt>
                  <dd className="preserve-lines">{course.draft.prerequisites}</dd>
                </>
              )}
              {(course.draft.outcomes?.filter((o) => o.trim()).length ?? 0) > 0 && (
                <>
                  <dt>{courseLabels.outcomes}</dt>
                  <dd>
                    <ul>
                      {course.draft.outcomes!.filter((o) => o.trim()).map((outcome, index) => (
                        <li key={index}>{outcome}</li>
                      ))}
                    </ul>
                  </dd>
                </>
              )}
            </dl>
          </div>

          <div>
            <h2>Glossar ({course.draft.glossary.length})</h2>
            {course.draft.glossary.length === 0 ? (
              <p className="muted">Kein Glossar angelegt.</p>
            ) : (
              <dl>
                {course.draft.glossary.map((entry) => (
                  <div key={entry.id}>
                    <dt>{entry.term || "(leerer Begriff)"}</dt>
                    <dd className="preserve-lines">{entry.definition || "(leere Erklärung)"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
