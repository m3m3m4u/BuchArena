"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import SiteHeader from "./site-header";
import { SchreibwerkstattNav } from "@/components/schreibwerkstatt/schreibwerkstatt-nav";
import { isFullscreenCourseStudyPath } from "@/lib/schreibwerkstatt/fullscreen-study";
import AnalyticsTracker from "./analytics-tracker";
import LesezeichenToast from "./lesezeichen-toast";
import SessionGuard from "./session-guard";
import SettingsCheckOverlay from "./settings-check-overlay";

type LayoutChromeProps = { children: ReactNode };

export default function LayoutChrome({ children }: LayoutChromeProps) {
  const pathname = usePathname();
  const isFullscreenStudy = isFullscreenCourseStudyPath(pathname);
  const isSchreibwerkstatt = pathname === "/schreibwerkstatt" || pathname.startsWith("/schreibwerkstatt/");
  const showMainHeader = pathname !== "/auth" && !isSchreibwerkstatt;
  const showSwHeader = isSchreibwerkstatt && !isFullscreenStudy;

  return (
    <>
      <SessionGuard />
      {showMainHeader && <SiteHeader />}
      {showSwHeader && <SchreibwerkstattNav />}
      <AnalyticsTracker />
      <LesezeichenToast />
      <SettingsCheckOverlay />
      <div id="main-content" className="site-main">{children}</div>
    </>
  );
}
