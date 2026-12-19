import "server-only";
import type { Db } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { initializeSwDatabase } from "./initialize";

const globalForSw = globalThis as typeof globalThis & {
  _swInitPromise?: Promise<void>;
  _swInitDbName?: string;
};

export async function getSwDatabase(): Promise<Db> {
  const db = await getDatabase();
  if (!globalForSw._swInitPromise || globalForSw._swInitDbName !== db.databaseName) {
    globalForSw._swInitDbName = db.databaseName;
    globalForSw._swInitPromise = initializeSwDatabase(db).catch((err) => {
      globalForSw._swInitPromise = undefined;
      throw err;
    });
  }
  await globalForSw._swInitPromise;
  return db;
}
