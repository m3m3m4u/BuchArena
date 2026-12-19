import { z } from "zod";
import { randomId } from "./random-id";
import { getTabLink, setTabLink, linkEvent } from "./draft-session";
export { draftFingerprint } from "./draft-fingerprint";
const schema = z.object({ id: z.uuid(), revision: z.number().int().positive(), ownerUserId: z.uuid(), savedHash: z.string().regex(/^[a-f0-9]{64}$/).optional() });
export type DraftLink = z.infer<typeof schema>;
export const getLinkSnapshot = getTabLink;
export function parseDraftLink(value: string) { try { return schema.parse(JSON.parse(value)); } catch { return null; } }
export function draftDocumentId(value: string): string | null {
  try { const parsed = JSON.parse(value); const id = parsed.id ?? parsed.documentId; return z.uuid().safeParse(id).success ? id : null; } catch { return null; }
}
export function subscribeLink(listener: () => void) {
  window.addEventListener(linkEvent, listener);
  return () => window.removeEventListener(linkEvent, listener);
}
export function writeDraftLink(value: DraftLink | null) {
  setTabLink(JSON.stringify(value ?? { documentId: randomId() }));
}
