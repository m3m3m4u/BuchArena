import { publicCourseSlug } from "./course-slug";
import type { PublicCourse, PublicCreator } from "./catalog";
import { supportedLocales } from "../i18n/config";

export type StructuredData = Record<string, unknown>;

export function metadataDescription(text: string): string {
  const normalized = text.replace(/\s+/gu, " ").trim();
  if (normalized.length <= 160) return normalized;
  return `${normalized.slice(0, 157).replace(/\s+\S*$/u, "")}…`;
}

/** Creator-authored text must never be able to close the enclosing script tag. */
export function serializeStructuredData(data: StructuredData): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function courseUrl(origin: string, slug: string): string {
  return `${origin}/schreibwerkstatt/kurse/${encodeURIComponent(slug)}`;
}

export function creatorUrl(origin: string, slug: string): string {
  return `${origin}/schreibwerkstatt/creator/${encodeURIComponent(slug)}`;
}

export function breadcrumbData(items: { name: string; url: string }[]): StructuredData {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem", position: index + 1, name: item.name, item: item.url,
    })),
  };
}

export function homeStructuredData(origin: string, locale: string, title: string, description: string, courses: readonly PublicCourse[]): StructuredData {
  const url = `${origin}/schreibwerkstatt`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization", "@id": `${url}#organization`, name: "BuchArena Schreibwerkstatt", url,
        logo: { "@type": "ImageObject", url: `${origin}/logo.png` },
      },
      {
        "@type": "WebSite", "@id": `${url}#website`, name: "BuchArena Schreibwerkstatt", url,
        description, inLanguage: [...supportedLocales], publisher: { "@id": `${url}#organization` },
      },
      {
        "@type": "CollectionPage", "@id": `${url}#webpage`, url, name: title,
        description, inLanguage: locale, isPartOf: { "@id": `${url}#website` },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: courses.map((course, index) => ({
            "@type": "ListItem", position: index + 1, name: course.title, url: courseUrl(origin, publicCourseSlug(course)),
          })),
        },
      },
    ],
  };
}

/** Use the exact same questions and answers as the visible FAQ. */
export function faqStructuredData(origin: string, locale: string, items: readonly { question: string; answer: string }[]): StructuredData {
  return {
    "@context": "https://schema.org", "@type": "FAQPage", "@id": `${origin}/schreibwerkstatt#faq`,
    inLanguage: locale,
    mainEntity: items.map((item) => ({
      "@type": "Question", name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}

function creatorEntity(origin: string, creator: PublicCreator) {
  const url = creatorUrl(origin, creator.slug);
  const sameAs = Object.values(creator.socialLinks).filter((value) => {
    try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
  });
  return {
    "@type": "Person", "@id": `${url}#creator`, name: creator.name, url,
    ...(creator.bio ? { description: creator.bio } : {}),
    ...(creator.focus ? { knowsAbout: creator.focus } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(creator.logoMediaId ? { image: `${origin}/api/schreibwerkstatt/media/${encodeURIComponent(creator.logoMediaId)}` } : {}),
  };
}

export function courseStructuredData(origin: string, course: PublicCourse, creator: PublicCreator | undefined, labels: { catalog: string; level: string }, purchaseAvailable = false): StructuredData {
  const url = courseUrl(origin, publicCourseSlug(course));
  const price = course.priceCents;
  const canEnroll = course.learningAvailable && price !== null && (price === 0 || purchaseAvailable);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage", "@id": `${url}#webpage`, url, name: course.title,
        description: course.summary, inLanguage: course.language,
        isPartOf: { "@id": `${origin}/schreibwerkstatt#website` }, mainEntity: { "@id": `${url}#course` },
      },
      {
        "@type": "Course", "@id": `${url}#course`, url, name: course.title,
        description: course.summary, inLanguage: course.language,
        image: course.coverMediaId ? `${origin}/api/schreibwerkstatt/media/${encodeURIComponent(course.coverMediaId)}` : `${origin}/logo.png`,
        about: course.category, educationalLevel: labels.level,
        ...(creator ? { provider: creatorEntity(origin, creator) } : {}),
        ...(course.outcomes.length ? { teaches: course.outcomes } : {}),
        ...(course.prerequisites ? { coursePrerequisites: course.prerequisites } : {}),
        ...(course.targetAudience ? { audience: { "@type": "EducationalAudience", audienceType: course.targetAudience } } : {}),
        ...(course.priceCents !== null ? { isAccessibleForFree: course.priceCents === 0 } : {}),
        ...(canEnroll && price !== null ? { offers: { "@type": "Offer", url, price: (price / 100).toFixed(2), priceCurrency: "EUR" } } : {}),
        // Titles are public; locked lesson bodies, answers and estimated durations are omitted.
        hasPart: course.lessons.map((lesson) => ({
          "@type": "LearningResource", name: lesson.title, learningResourceType: "Lesson",
          ...(lesson.isPreview ? { url: `${url}/vorschau/${encodeURIComponent(lesson.id)}`, isAccessibleForFree: true } : {}),
        })),
      },
      breadcrumbData([{ name: labels.catalog, url: `${origin}/schreibwerkstatt#kurse` }, { name: course.title, url }]),
    ],
  };
}

export function creatorStructuredData(origin: string, creator: PublicCreator, locale: string, catalogLabel: string): StructuredData {
  const url = creatorUrl(origin, creator.slug);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage", "@id": `${url}#webpage`, url, name: creator.name,
        inLanguage: locale, mainEntity: creatorEntity(origin, creator),
        isPartOf: { "@id": `${origin}/schreibwerkstatt#website` },
      },
      breadcrumbData([{ name: catalogLabel, url: `${origin}/schreibwerkstatt#kurse` }, { name: creator.name, url }]),
    ],
  };
}
