/**
 * Unread-Message-Notification Worker
 *
 * Läuft als Hintergrundprozess auf dem Node.js-Server.
 * - Prüft alle 15 Minuten auf ungelesene Nachrichten, die älter als 24 Stunden sind
 * - Sendet eine E-Mail-Benachrichtigung an User, die `emailOnUnreadMessages` aktiviert haben
 * - Speichert Zeitstempel der letzten Benachrichtigung, um Spam zu vermeiden
 */

import { getMessageConversationsCollection, getUsersCollection } from "@/lib/mongodb";
import { sendMail } from "@/lib/mail";

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // 15 Minuten
const UNREAD_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 Stunden
const MIN_NOTIFY_GAP_MS = 24 * 60 * 60 * 1000; // Max. 1 Benachrichtigung pro 24h

let workerRunning = false;

async function checkUnreadMessages(): Promise<void> {
  const users = await getUsersCollection();
  const convCol = await getMessageConversationsCollection();

  // Alle User mit aktivierter Benachrichtigung
  type EligibleUser = Pick<import("mongodb").WithId<import("@/lib/mongodb").UserDocument>, "_id" | "username" | "email" | "displayName" | "lastUnreadNotifiedAt" | "emailNotifyFailCount">;

  const MAX_FAIL_COUNT = 3;
  const now = new Date();
  const threshold = new Date(now.getTime() - UNREAD_THRESHOLD_MS);
  const minNotifyBefore = new Date(now.getTime() - MIN_NOTIFY_GAP_MS);

  const eligibleUsers: EligibleUser[] = await users
    .find(
      {
        emailOnUnreadMessages: true,
        status: { $ne: "deactivated" },
        $and: [
          { $or: [{ emailNotifyFailCount: { $exists: false } }, { emailNotifyFailCount: { $lt: MAX_FAIL_COUNT } }] },
          { $or: [{ lastUnreadNotifiedAt: { $exists: false } }, { lastUnreadNotifiedAt: { $lt: minNotifyBefore } }] },
        ],
      },
      { projection: { username: 1, email: 1, lastUnreadNotifiedAt: 1, displayName: 1, emailNotifyFailCount: 1 } },
    )
    .toArray();

  const esc = (v: unknown) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  for (const user of eligibleUsers) {
    // Ungelesene Nachrichten aus messageConversations – identische Datenquelle wie die UI
    // Nur Konversationen zählen, deren letzte Nachricht älter als 24h ist (Threshold)
    const [resA, resB] = await Promise.all([
      convCol.aggregate<{ total: number }>([
        { $match: { userA: user.username, unreadForA: { $gt: 0 }, latestCreatedAt: { $lt: threshold } } },
        { $group: { _id: null, total: { $sum: "$unreadForA" } } },
      ]).toArray(),
      convCol.aggregate<{ total: number }>([
        { $match: { userB: user.username, unreadForB: { $gt: 0 }, latestCreatedAt: { $lt: threshold } } },
        { $group: { _id: null, total: { $sum: "$unreadForB" } } },
      ]).toArray(),
    ]);

    const unreadCount = (resA[0]?.total ?? 0) + (resB[0]?.total ?? 0);

    if (unreadCount === 0) continue;

    // Atomar claimen, damit parallele Instanzen keine Doppelmails versenden
    const claimed = await users.updateOne(
      {
        _id: user._id,
        $or: [{ lastUnreadNotifiedAt: { $exists: false } }, { lastUnreadNotifiedAt: { $lt: minNotifyBefore } }],
      },
      { $set: { lastUnreadNotifiedAt: now } },
    );
    if (claimed.modifiedCount === 0) continue;

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? "https://bucharena.org";
    const name = esc(user.displayName || user.username);

    try {
      await sendMail(
        user.email,
        `BuchArena – ${unreadCount} ungelesene Nachricht${unreadCount > 1 ? "en" : ""}`,
        `
        <div style="font-family:sans-serif;max-width:480px;margin:0 auto">
          <h2>Ungelesene Nachrichten</h2>
          <p>Hallo <strong>${name}</strong>,</p>
          <p>du hast <strong>${unreadCount}</strong> ungelesene Nachricht${unreadCount > 1 ? "en" : ""} auf der BuchArena, die seit mehr als 24\u00a0Stunden auf dich warten.</p>
          <p><a href="${baseUrl}/nachrichten" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none">Nachrichten lesen</a></p>
          <p style="font-size:0.85em;color:#666">Du kannst diese Benachrichtigung jederzeit in deinen <a href="${baseUrl}/profil?tab=konto" style="color:#2563eb">Kontoeinstellungen</a> deaktivieren.</p>
        </div>
        `,
      );

      // Erfolg: Fehlerzähler zurücksetzen
      await users.updateOne(
        { username: user.username },
        { $unset: { emailNotifyFailCount: "" } },
      );

      console.log(`[UnreadNotify] Benachrichtigung an ${user.username} (${unreadCount} ungelesen)`);
    } catch (err) {
      const newFailCount = (user.emailNotifyFailCount ?? 0) + 1;
      const autoDisable = newFailCount >= MAX_FAIL_COUNT;

      // lastUnreadNotifiedAt setzen, um sofortigen Retry zu verhindern
      const updateFields: Record<string, unknown> = {
        lastUnreadNotifiedAt: now,
        emailNotifyFailCount: newFailCount,
      };
      if (autoDisable) {
        updateFields.emailOnUnreadMessages = false;
      }

      await users.updateOne(
        { username: user.username },
        { $set: updateFields },
      );

      if (autoDisable) {
        console.warn(
          `[UnreadNotify] E-Mail-Benachrichtigung fuer ${user.username} nach ${newFailCount} Fehlern automatisch deaktiviert.`,
        );
      } else {
        console.error(`[UnreadNotify] Fehler beim Senden an ${user.username} (${newFailCount}/${MAX_FAIL_COUNT}):`, err);
      }
    }
  }
}

async function workerLoop(): Promise<void> {
  while (true) {
    try {
      await checkUnreadMessages();
    } catch (err) {
      console.error("[UnreadNotify] Worker-Fehler:", err);
    }

    await new Promise((resolve) => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
}

/**
 * Startet den Worker exakt einmal pro Server-Prozess.
 */
export function startUnreadNotifyWorker(): void {
  if (workerRunning) return;
  workerRunning = true;

  console.log("[UnreadNotify] Worker gestartet.");
  void workerLoop();
}
