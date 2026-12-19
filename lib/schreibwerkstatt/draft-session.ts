// The active draft belongs to this tab. Shared localStorage keys are migration
// and last-used backups only; storage events must never switch another editor.
const snapshotKey = "kursplattform.course-draft.v1";
const linkKey = "eduarena.draft-link.v1";
const tabKey = "eduarena.tab-course.v1";
export const draftEvent = "kursplattform:draft";
export const linkEvent = "bucharena_sw:draft-link";
let snapshot: string | undefined;
let link: string | undefined;
let cacheQueued = false;

function initialize() {
  if (snapshot !== undefined) return;
  try {
    const value = JSON.parse(sessionStorage.getItem(tabKey) ?? "null");
    if (value && typeof value.snapshot === "string" && typeof value.link === "string") { snapshot = value.snapshot; link = value.link; return; }
  } catch {}
  try { snapshot = localStorage.getItem(snapshotKey) ?? ""; link = localStorage.getItem(linkKey) ?? ""; }
  catch { snapshot = ""; link = ""; }
  persistTab();
}
function persistTab() {
  // Store the pair atomically. A quota failure must not leave a new course ID
  // attached to the previous course's content when this tab reloads.
  try { sessionStorage.setItem(tabKey, JSON.stringify({ snapshot, link })); return true; } catch { return false; }
}
export function getTabSnapshot() { initialize(); return snapshot!; }
export function getTabLink() { initialize(); return link!; }

function cacheIdentity(value: string) {
  try {
    const parsed = JSON.parse(value);
    const id = parsed.id ?? parsed.documentId;
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) return null;
    return `${typeof parsed.ownerUserId === "string" ? parsed.ownerUserId : "local"}:${id}`;
  } catch { return null; }
}
function cacheDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("eduarena-draft-cache", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function cacheCurrent() {
  if (cacheQueued) return;
  cacheQueued = true;
  // A remote load replaces content and identity synchronously. Cache the final
  // pair, never the intermediate content under the previous course's identity.
  queueMicrotask(() => {
    cacheQueued = false;
    const identity = cacheIdentity(link!);
    if (!identity || !snapshot) return;
    const entry = { snapshot, link };
    void cacheDatabase().then(db => {
      const tx = db.transaction("drafts", "readwrite");
      tx.objectStore("drafts").put(entry, identity);
      tx.oncomplete = tx.onabort = () => db.close();
    }).catch(() => { /* The tab copy and version history remain available. */ });
  });
}
export async function cachedDraft(ownerId: string, id: string): Promise<{ snapshot: string; link: string } | null> {
  const db = await cacheDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("drafts").objectStore("drafts").get(`${ownerId}:${id}`);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
export function setTabSnapshot(value: string) {
  initialize(); snapshot = value;
  const stored = persistTab();
  try { localStorage.setItem(snapshotKey, value); } catch {}
  cacheCurrent();
  window.dispatchEvent(new Event(draftEvent));
  return stored;
}
export function setTabLink(value: string) {
  initialize(); link = value;
  persistTab();
  try { localStorage.setItem(linkKey, value); } catch {}
  cacheCurrent();
  window.dispatchEvent(new Event(linkEvent));
}

/** Clear only copies attached to this deleted course; never reset a different open draft. */
export function forgetDeletedDraft(ownerId: string, id: string) {
  initialize();
  const identity = `${ownerId}:${id}`;
  if (cacheIdentity(link!) === identity) {
    snapshot = ""; link = ""; persistTab();
    window.dispatchEvent(new Event(draftEvent));
    window.dispatchEvent(new Event(linkEvent));
  }
  try {
    if (cacheIdentity(localStorage.getItem(linkKey) ?? "") === identity) {
      localStorage.removeItem(snapshotKey); localStorage.removeItem(linkKey);
    }
  } catch {}
  void cacheDatabase().then(db => {
    const tx = db.transaction("drafts", "readwrite");
    tx.objectStore("drafts").delete(identity);
    tx.oncomplete = tx.onabort = () => db.close();
  }).catch(() => {});
}
