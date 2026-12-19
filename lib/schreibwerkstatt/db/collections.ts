import "server-only";
import { getSwDatabase } from "./client";
import { SW_COLLECTIONS } from "./collection-names";
import type { User, Creator, Course, Lesson, Media, GlossaryTerm, Question, Product, Enrollment, LessonProgress, PlatformSettings } from "../domain/schemas";

export async function getCollections() {
  const db = await getSwDatabase();
  return {
    users: db.collection<User>(SW_COLLECTIONS.users),
    creators: db.collection<Creator>(SW_COLLECTIONS.creators),
    courses: db.collection<Course>(SW_COLLECTIONS.courses),
    lessons: db.collection<Lesson>(SW_COLLECTIONS.lessons),
    media: db.collection<Media>(SW_COLLECTIONS.media),
    glossaryTerms: db.collection<GlossaryTerm>(SW_COLLECTIONS.glossaryTerms),
    questions: db.collection<Question>(SW_COLLECTIONS.questions),
    products: db.collection<Product>(SW_COLLECTIONS.products),
    enrollments: db.collection<Enrollment>(SW_COLLECTIONS.enrollments),
    lessonProgress: db.collection<LessonProgress>(SW_COLLECTIONS.lessonProgress),
    platformSettings: db.collection<PlatformSettings>(SW_COLLECTIONS.platformSettings),
  };
}

export { SW_COLLECTIONS };
