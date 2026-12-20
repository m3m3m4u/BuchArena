import type { Metadata } from "next";
import { EXAMPLE_COURSE_DRAFT, EXAMPLE_FORMAT_CATALOG } from "@/lib/schreibwerkstatt/domain/example-course";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { ExampleCourseViewer } from "@/components/schreibwerkstatt/example-course-viewer";

export const metadata: Metadata = {
  title: "Beispielkurs: Alle Formate (nicht buchbar)",
  description:
    "Interaktive Format-Vorschau der BuchArena Schreibwerkstatt mit allen Inhaltsblöcken, Übungstypen, Glossar und Abschluss-Feedback – nicht buchbar.",
  robots: { index: false, follow: false },
};

export default function ExampleCoursePage() {
  const dict = getDictionary("de");
  return (
    <main tabIndex={-1} className="container workshop-overview-page" lang="de">
      <ExampleCourseViewer
        draft={EXAMPLE_COURSE_DRAFT}
        formats={EXAMPLE_FORMAT_CATALOG}
        labels={dict.workshop}
        playerLabels={dict.player}
        courseLabels={dict.course}
      />
    </main>
  );
}
