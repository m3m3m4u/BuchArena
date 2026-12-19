"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicCourse } from "@/lib/schreibwerkstatt/domain/catalog";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";

export function Curriculum({ course, labels, activeLessonId }: {
  course: PublicCourse; labels: Pick<Dictionary, "course">; activeLessonId?: string;
}) {
  const [enrolled, setEnrolled] = useState(false);
  useEffect(() => {
    if (!course.learningAvailable) return;
    const controller = new AbortController();
    void fetch(`/api/schreibwerkstatt/enrollments/${course.id}`, { cache: "no-store", signal: controller.signal }).then(async (response) => { if (response.ok) setEnrolled(Boolean((await response.json()).enrollment)); }).catch(() => {});
    return () => controller.abort();
  }, [course.id, course.learningAvailable]);
  return (
    <div className="curriculum">
        <ul>{course.lessons.map((lesson) => <li key={lesson.id} className={activeLessonId === lesson.id ? "is-current" : ""}>
          {enrolled ? <Link href={`/schreibwerkstatt/lernen/${course.slug}/${lesson.id}`}><Icon name="play" /><span>{lesson.title}</span></Link> : lesson.isPreview || lesson.hasFreeVideos ? <Link href={`/schreibwerkstatt/kurse/${course.slug}/vorschau/${lesson.id}`} aria-current={activeLessonId === lesson.id ? "page" : undefined}><Icon name="play" /><span>{lesson.title}</span>{lesson.isPreview && <span className="lesson-status">{labels.course.preview}</span>}</Link> : <span className="locked-lesson"><Icon name="lock" /><span>{lesson.title}</span><span className="sr-only">{labels.course.locked}</span></span>}
        </li>)}</ul>
    </div>
  );
}
