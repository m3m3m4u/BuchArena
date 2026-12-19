"use client";
import { randomId } from "./random-id";
import { DRAFT_MAX_BYTES, jsonBytes } from "@/lib/schreibwerkstatt/domain/draft-limits";
import { draftDocumentId, getLinkSnapshot, writeDraftLink } from "./local-draft-link";
export type DraftCheckpoint = { id: string; createdAt: number; title: string; snapshot: string; bytes: number; documentId?: string };
export const historyEvent = "bucharena_sw:draft-history";
let lastSnapshot = ""; let lastDocumentId: string | null = null; let lastCheckpoint = 0; let writes = Promise.resolve();
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => { const request = indexedDB.open("eduarena-draft-history", 1); request.onupgradeneeded = () => request.result.createObjectStore("checkpoints", { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(new Error("HISTORY_UNAVAILABLE")); });
}
export async function draftCheckpoints(): Promise<DraftCheckpoint[]> {
  const db = await database(); try { return await new Promise((resolve, reject) => { const request = db.transaction("checkpoints").objectStore("checkpoints").getAll(); request.onsuccess = () => resolve((request.result as DraftCheckpoint[]).sort((a, b) => b.createdAt - a.createdAt)); request.onerror = () => reject(new Error("HISTORY_UNAVAILABLE")); }); } finally { db.close(); }
}
export function checkpointDraft(snapshot: string, force = false): Promise<void> {
  if (!snapshot) return writes;
  let value: { title?: string }; try { value = JSON.parse(snapshot); } catch { return writes; }
  if (jsonBytes(value) > DRAFT_MAX_BYTES) return writes;
  if (!draftDocumentId(getLinkSnapshot())) writeDraftLink(null);
  const documentId = draftDocumentId(getLinkSnapshot());
  if (documentId === lastDocumentId && (snapshot === lastSnapshot || (!force && Date.now() - lastCheckpoint < 30_000))) return writes;
  lastSnapshot = snapshot; lastDocumentId = documentId; lastCheckpoint = Date.now();
  const entry: DraftCheckpoint = { id: randomId(), createdAt: Date.now(), title: typeof value.title === "string" ? value.title.slice(0, 200) : "", snapshot, bytes: new TextEncoder().encode(snapshot).byteLength, ...(documentId ? { documentId } : {}) };
  writes = writes.catch(() => {}).then(async () => {
    const db = await database();
    try { await new Promise<void>((resolve, reject) => { const tx = db.transaction("checkpoints", "readwrite"); const store = tx.objectStore("checkpoints"); const request = store.getAll(); request.onsuccess = () => { store.put(entry); let bytes = entry.bytes; let count = 1; const existing = (request.result as DraftCheckpoint[]).sort((a, b) => b.createdAt - a.createdAt); for (const old of existing) { bytes += old.bytes; if (++count > 20 || bytes > 20_000_000) store.delete(old.id); } }; tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error("HISTORY_UNAVAILABLE")); tx.onabort = () => reject(new Error("HISTORY_UNAVAILABLE")); }); }
    finally { db.close(); }
    window.dispatchEvent(new Event(historyEvent));
  });
  return writes.catch((error) => { if (lastSnapshot === snapshot && lastDocumentId === documentId) lastSnapshot = ""; throw error; });
}
export async function clearDraftHistory(documentId: string | null = null) {
  await writes.catch(() => {}); const db = await database();
  try { await new Promise<void>((resolve, reject) => { const tx = db.transaction("checkpoints", "readwrite"); const store = tx.objectStore("checkpoints"); const request = store.getAll(); request.onsuccess = () => { for (const entry of request.result as DraftCheckpoint[]) if (!entry.documentId || entry.documentId === documentId) store.delete(entry.id); }; tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error("HISTORY_UNAVAILABLE")); }); } finally { db.close(); }
  lastSnapshot = ""; lastDocumentId = null; lastCheckpoint = 0; window.dispatchEvent(new Event(historyEvent));
}
