/**
 * Social-Media-Publisher Worker
 *
 * Läuft im Node.js Server Runtime (über instrumentation.ts).
 * Prüft jede Minute, ob terminierte oder über Zeitslot geplante Beiträge fällig sind,
 * und erholt hängen gebliebene "publishing"-Jobs nach Zeitüberschreitung.
 */

import {
  getSocialAccountsCollection,
  getSocialPostsCollection,
} from "@/lib/social-publisher-db";
import { publishInstagramPost } from "@/lib/social-publisher-meta";

const CHECK_INTERVAL_MS = 60 * 1000; // jede Minute
const INITIAL_DELAY_MS = 15 * 1000;
const STALE_PUBLISHING_MS = 15 * 60 * 1000;
const RETENTION_CHECK_INTERVAL_MS = 60 * 60 * 1000; // stündlich
const INACTIVE_ACCOUNT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 Tage

let workerStarted = false;
let tickRunning = false;
let lastRetentionCleanupMs = 0;

async function processSocialPublisherQueue(): Promise<void> {
  if (tickRunning) return;
  tickRunning = true;

  try {
    const postsCol = await getSocialPostsCollection();
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_PUBLISHING_MS);

    // Hängen gebliebene Veröffentlichungen nach Crash/Timeout als fehlgeschlagen markieren
    await postsCol.updateMany(
      {
        status: "publishing",
        lastAttemptAt: { $lt: staleThreshold },
      },
      {
        $set: {
          status: "failed",
          errorMessage:
            "Veröffentlichung wurde unterbrochen (Zeitüberschreitung). Bitte erneut versuchen.",
          updatedAt: now,
        },
      },
    );

    const duePosts = await postsCol
      .find({
        platform: "instagram",
        status: "scheduled",
        scheduledFor: { $lte: now },
      })
      .sort({ scheduledFor: 1 })
      .limit(5)
      .toArray();

    for (const post of duePosts) {
      if (!post._id) continue;
      await publishInstagramPost(post._id.toString());
    }

    // Aufbewahrungsfrist: getrennte/ungültige Konten spätestens nach 90 Tagen bereinigen
    if (now.getTime() - lastRetentionCleanupMs >= RETENTION_CHECK_INTERVAL_MS) {
      lastRetentionCleanupMs = now.getTime();
      const cutoff = new Date(now.getTime() - INACTIVE_ACCOUNT_RETENTION_MS);
      const accountsCol = await getSocialAccountsCollection();
      await accountsCol.deleteMany({
        status: "needs_reconnect",
        updatedAt: { $lt: cutoff },
      });
    }
  } finally {
    tickRunning = false;
  }
}

export function startSocialPublisherWorker(): void {
  if (workerStarted) return;
  workerStarted = true;

  setTimeout(() => {
    void processSocialPublisherQueue().catch((err) => {
      console.error("[SocialPublisher-Worker] Fehler bei initialer Prüfung:", err);
    });
  }, INITIAL_DELAY_MS);

  setInterval(() => {
    void processSocialPublisherQueue().catch((err) => {
      console.error("[SocialPublisher-Worker] Fehler bei periodischer Prüfung:", err);
    });
  }, CHECK_INTERVAL_MS);
}
