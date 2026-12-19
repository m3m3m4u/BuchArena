import { MediaImage } from "./media-image";
import Link from "next/link";
import type { PublicCourse, PublicCreator } from "@/lib/schreibwerkstatt/domain/catalog";
import { GeneratedCourseCover } from "./generated-course-cover";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { CourseCoverImage } from "./course-cover-image";
export function CourseCover({ course, creator, labels, href }: { course: PublicCourse; creator?: PublicCreator; labels: Dictionary["artwork"]; href?: string }) {
  if (course.coverMediaId) return <CourseCoverImage key={course.coverMediaId} src={`/api/schreibwerkstatt/media/${course.coverMediaId}`} alt={course.artworkLabel} crop={course.coverCrop} labels={labels} href={href} />;
  const placeholder = <GeneratedCourseCover title={course.title} language={course.language} author={creator} />;
  return href ? <Link href={href} tabIndex={-1} aria-hidden="true">{placeholder}</Link> : placeholder;
}
export function CreatorAvatar({ creator, className = "" }: { creator: PublicCreator; className?: string }) {
  return <span className={`creator-avatar ${className}`} aria-hidden="true">{creator.logoMediaId ? <MediaImage src={`/api/schreibwerkstatt/media/${creator.logoMediaId}`} alt="" width={160} height={160} sizes={className.includes("avatar-profile") ? "112px" : className.includes("avatar-large") ? "88px" : "44px"} /> : creator.initials}</span>;
}
