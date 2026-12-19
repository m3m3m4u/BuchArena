import { publicCourseSlug } from "@/lib/schreibwerkstatt/domain/course-slug";
import Link from "next/link";
import { countLessons, type PublicCourse, type PublicCreator } from "@/lib/schreibwerkstatt/domain/catalog";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { defaultLocale, formatMoney, type Locale } from "@/lib/schreibwerkstatt/i18n/config";
import { CourseCover, CreatorAvatar } from "./course-cover";
import { CourseDuration } from "./course-duration";

export function CourseCard({ course, creator, labels, locale = defaultLocale }: {
  course: PublicCourse; creator?: PublicCreator;
  labels: Pick<Dictionary, "catalog" | "artwork">;
  locale?: Locale;
}) {
  return (
    <article className="course-card">
      <div className="course-cover-link">
        <CourseCover course={course} creator={creator} labels={labels.artwork} href={`/schreibwerkstatt/kurse/${publicCourseSlug(course)}`} />
      </div>
      <div className="course-card-copy">
        <p className="course-category">{course.category}</p>
        <h3><Link href={`/schreibwerkstatt/kurse/${publicCourseSlug(course)}`}>{course.title}</Link></h3>
        <p className="course-summary">{course.summary}</p>
      </div>
      <div className="course-card-bottom">
        {creator && <Link className="creator-byline" href={`/schreibwerkstatt/creator/${creator.slug}`}><CreatorAvatar creator={creator} />{creator.name}</Link>}
        <div className="course-card-facts">
          <span className="course-meta">{countLessons(course)} {labels.catalog.lessons}</span>
          <CourseDuration estimate={course.estimatedDuration} labels={labels.catalog} />
          <span className={`course-price${course.priceCents === 0 ? " is-free" : ""}`}>
            {course.priceCents === null ? labels.catalog.pricePending : course.priceCents === 0 ? labels.catalog.free : formatMoney(course.priceCents, locale)}
          </span>
        </div>
      </div>
    </article>
  );
}
