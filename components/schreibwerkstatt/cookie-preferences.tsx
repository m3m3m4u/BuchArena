"use client";

import { openCookieSettings } from "@/lib/cookie-consent";

export function PrivacySettingsButton({ label = "Cookie-Einstellungen", className }: { label?: string; className?: string }) {
  return (
    <button type="button" className={className ?? "text-button"} onClick={openCookieSettings}>
      {label}
    </button>
  );
}
