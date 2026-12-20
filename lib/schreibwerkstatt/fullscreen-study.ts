/**
 * Returns true on distraction-free course study routes where global
 * BuchArena/Schreibwerkstatt headers and footers should be hidden.
 */
export function isFullscreenCourseStudyPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (pathname === "/schreibwerkstatt/lernen" || pathname.startsWith("/schreibwerkstatt/lernen/")) {
    return true;
  }
  if (pathname === "/schreibwerkstatt/beispielkurs" || pathname.startsWith("/schreibwerkstatt/beispielkurs/")) {
    return true;
  }
  return /^\/schreibwerkstatt\/kurse\/[^/]+\/vorschau(?:\/|$)/.test(pathname);
}
