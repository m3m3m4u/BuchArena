export const CONSENT_KEY = "eduarena.privacy.v1";
export const CONSENT_MAX_AGE = 180 * 24 * 60 * 60 * 1000;
export type Consent = { version: 1; youtube: boolean; analytics?: boolean; savedAt: number };
export function parseConsent(raw: string | null, now?: number): Consent | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    const current = now ?? Date.now();
    if (value?.version !== 1 || typeof value.youtube !== "boolean" || !Number.isFinite(value.savedAt) || value.savedAt > current || current - value.savedAt >= CONSENT_MAX_AGE) return null;
    return { version: 1, youtube: value.youtube, ...(typeof value.analytics === "boolean" ? { analytics: value.analytics } : {}), savedAt: value.savedAt };
  } catch { return null; }
}
