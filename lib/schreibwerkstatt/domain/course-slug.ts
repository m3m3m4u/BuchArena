type CourseLinkSource = { slug: string; title: string; titleSlug?: string };

export function courseTitleBase(title: string): string {
  return title.normalize("NFC").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe")
    .replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 100).replace(/^-|-$/g, "") || "kurs";
}

const workshop = /^kurs-([0-9a-f-]{36})$/;
export function publicCourseSlug(course: CourseLinkSource) {
  return course.titleSlug ?? course.slug;
}

export function courseLinkSlugs(course: CourseLinkSource & { id: string }) {
  const uuid = workshop.exec(course.slug)?.[1];
  const code = uuid ? course.slug : "~" + course.id;
  const titleAndCode = courseTitleBase(course.title) + "~" + (uuid ?? code);
  return { code, titleAndCode, title: publicCourseSlug(course) };
}

export function storedCourseSlug(segment: string): string {
  const match = /^[a-z0-9-]+~([0-9a-f-]{36})$/.exec(segment);
  return match ? "kurs-" + match[1] : segment;
}

export function numberedTitle(base: string, number: number) {
  return number === 1 ? base : base + "-" + number;
}
