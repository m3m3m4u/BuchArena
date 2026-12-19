import { MongoServerError, type Db } from "mongodb";
import { courseTitleBase, numberedTitle } from "../domain/course-slug";

type Alias = { _id: string; slug: string; base: string };
const aliases = (db: Db) => db.collection<Alias>("sw_course_title_aliases");

export async function claimTitle(db: Db, slug: string, title: string) {
  const base = courseTitleBase(title);
  const registry = aliases(db);
  const existing = await registry.findOne({ slug, base });
  if (existing) return existing._id;
  for (let number = 1; ; number++) {
    const candidate = numberedTitle(base, number);
    if (/^kurs-[0-9a-f-]{36}$/.test(candidate)) continue;
    if (candidate !== slug && await db.collection("sw_courses").findOne({ slug: candidate }, { projection: { _id: 1 } })) continue;
    try {
      await registry.insertOne({ _id: candidate, slug, base });
      return candidate;
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
      if ((await registry.findOne({ _id: candidate }))?.slug === slug) return candidate;
    }
  }
}

async function initialize(db: Db) {
  await aliases(db).createIndex({ slug: 1, base: 1 });
  for await (const course of db.collection("sw_courses").find({ status: "published" }, { projection: { title: 1, slug: 1 } }).sort({ createdAt: 1, _id: 1 })) {
    await claimTitle(db, course.slug, course.title);
  }
  for await (const row of db.collection("sw_course_drafts").find({ "publication.status": "published" }, { projection: { "publication.slug": 1, "publication.snapshot.title": 1 } }).sort({ "publication.publishedAt": 1, _id: 1 })) {
    await claimTitle(db, row.publication.slug, row.publication.snapshot.title);
  }
}

const initialized = new Map<string, Promise<void>>();
export function ensureCourseAliases(db: Db) {
  let ready = initialized.get(db.databaseName);
  if (!ready) {
    ready = initialize(db).catch(error => { initialized.delete(db.databaseName); throw error; });
    initialized.set(db.databaseName, ready);
  }
  return ready;
}

export async function resolveTitleAlias(db: Db, title: string) {
  return (await aliases(db).findOne({ _id: title }))?.slug ?? title;
}
