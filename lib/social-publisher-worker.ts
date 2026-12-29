/**
 * Social-Media-Publisher Worker
 *
 * Läuft im Node.js Server Runtime (über instrumentation.ts).
 * Prüft jede Minute, ob terminierte oder über Zeitslot geplante Beiträge fällig sind,
 * und erholt hängen gebliebene "publishing"-Jobs nach Zeitüberschreitung.
 */

import { decryptSecret, encryptSecret } from "@/lib/social-publisher-crypto";
import {
  getSocialAccountsCollection,
  getSocialPostsCollection,
} from "@/lib/social-publisher-db";
import {
  checkDueFacebookReels,
  publishSocialPost,
  refreshInstagramLongLivedToken,
} from "@/lib/social-publisher-meta";

const CHECK_INTERVAL_MS = 60 * 1000; // jede Minute
const INITIAL_DELAY_MS = 15 * 1000;
const STALE_PUBLISHING_MS = 15 * 60 * 1000;
const RETENTION_CHECK_INTERVAL_MS = 60 * 60 * 1000; // stündlich
const INACTIVE_ACCOUNT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000; // 90 Tage
const TOKEN_REFRESH_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 Tage vor Ablauf
const MIN_TOKEN_AGE_FOR_REFRESH_MS = 24 * 60 * 60 * 1000; // frühestens nach 24h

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
        facebookReelCheckAt: { $exists: false },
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

    await checkDueFacebookReels(now).catch(error =>
      console.error("[SocialPublisher] Facebook-Reel-Status konnte nicht geprüft werden", error),
    );

    const duePosts = await postsCol
      .find({
        platform: { $in: ["instagram", "facebook", "youtube"] },
        status: "scheduled",
        scheduledFor: { $lte: now },
      })
      .sort({ scheduledFor: 1 })
      .limit(5)
      .toArray();

    for (const post of duePosts) {
      if (!post._id) continue;
      await publishSocialPost(post._id.toString());
    }

    // Aufbewahrungsfrist & Token-Erneuerung (stündlich)
    if (now.getTime() - lastRetentionCleanupMs >= RETENTION_CHECK_INTERVAL_MS) {
      lastRetentionCleanupMs = now.getTime();
      const cutoff = new Date(now.getTime() - INACTIVE_ACCOUNT_RETENTION_MS);
      const accountsCol = await getSocialAccountsCollection();
      await accountsCol.deleteMany({
        status: "needs_reconnect",
        updatedAt: { $lt: cutoff },
      });

      const refreshBefore = new Date(now.getTime() + TOKEN_REFRESH_WINDOW_MS);
      const minUpdatedBefore = new Date(now.getTime() - MIN_TOKEN_AGE_FOR_REFRESH_MS);
      const expiringAccounts = await accountsCol
        .find({
          authProvider: "instagram_login",
          status: "active",
          tokenExpiresAt: { $gt: now, $lte: refreshBefore },
          updatedAt: { $lte: minUpdatedBefore },
        })
        .limit(20)
        .toArray();

      for (const acc of expiringAccounts) {
        try {
          const currentToken = decryptSecret(acc.encryptedAccessToken);
          const refreshed = await refreshInstagramLongLivedToken(currentToken);
          await accountsCol.updateOne(
            { _id: acc._id },
            {
              $set: {
                encryptedAccessToken: encryptSecret(refreshed.accessToken),
                tokenExpiresAt: refreshed.tokenExpiresAt,
                updatedAt: new Date(),
              },
            },
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(
            "[SocialPublisher-Worker] Token-Refresh fehlgeschlagen:",
            acc.username,
            message,
          );
          if (/\[Code 190\b|invalid_grant|expired|revoked/i.test(message)) {
            await accountsCol.updateOne(
              { _id: acc._id },
              {
                $set: {
                  status: "needs_reconnect",
                  lastError: "Zugang abgelaufen oder widerrufen. Bitte Konto erneut verbinden.",
                  updatedAt: new Date(),
                },
              },
            );
          }
        }
      }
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
