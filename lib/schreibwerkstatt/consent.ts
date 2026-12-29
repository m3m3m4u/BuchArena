"use client";

import { useSyncExternalStore } from "react";
import {
  CONSENT_CHANGED_EVENT,
  getStoredConsent,
  openCookieSettings,
  persistConsent,
} from "@/lib/cookie-consent";

export type SwConsent = { version: 1; youtube: boolean; analytics: boolean; savedAt: number };

function snapshot(): string {
  const choice = getStoredConsent();
  if (!choice) return "";
  return choice === "all" ? "all" : "essential";
}

function subscribe(listener: () => void) {
  const onStorage = () => listener();
  window.addEventListener("storage", onStorage);
  window.addEventListener(CONSENT_CHANGED_EVENT, listener);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CONSENT_CHANGED_EVENT, listener);
    window.removeEventListener("focus", listener);
  };
}

export function useConsent(): SwConsent | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  if (!raw) return null;
  const youtube = raw === "all";
  return { version: 1, youtube, analytics: false, savedAt: 0 };
}

export function saveConsent(youtube: boolean, _analytics = false): boolean {
  void _analytics;
  try {
    persistConsent(youtube ? "all" : "essential");
    return true;
  } catch {
    return false;
  }
}

export { openCookieSettings };
