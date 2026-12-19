import type { SVGProps } from "react";

const paths = {
  message: "M4 4h16v12H8l-4 4V4Zm4 4h8m-8 4h5",
  book: "M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-3H4V4Zm16 0h-4a3 3 0 0 0-3 3v14a4 4 0 0 1 4-3h3V4Z",
  check: "m5 12 4 4L19 6",
  monitor: "M3 4h18v13H3V4Zm5 17h8m-4-4v4",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2",
  signOut: "M9 3H4v18h5m6-14 5 5-5 5M9 12h11",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z",
  layers: "m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5",
  search: "M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM16 16l5 5",
  play: "m9 5 11 7-11 7V5Z",
  pause: "M7 5h3v14H7V5Zm7 0h3v14h-3V5Z",
  image: "M4 5h16v14H4V5Zm4 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM4 16l5-5 4 4 3-3 4 4",
  audio: "M11 5 6 9H3v6h3l5 4V5Zm4.5 3.5a5 5 0 0 1 0 7m2.8-9.8a9 9 0 0 1 0 12.6",
  lightbulb: "M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1.1 2.1h4.8c.1-.8.4-1.5 1.1-2.1A6 6 0 0 0 12 3Z",
  lock: "M6 10h12v11H6V10Zm3 0V6a3 3 0 0 1 6 0v4",
  close: "m6 6 12 12M18 6 6 18",
  copy: "M9 9h10v11H9V9ZM5 15H4V4h11v1",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  chevron: "m8 4 8 8-8 8",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 2",
  globe: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM2 12h20M12 2c5 5 5 15 0 20-5-5-5-15 0-20Z",
  youtube: "M3 5h18v14H3V5Zm7 4 5 3-5 3V9Z",
  instagram: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5Zm9 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm1-5h.01",
  linkedin: "M3 9h4v12H3V9Zm0-6h4v4H3V3Zm8 6h4v2c1-3 6-3 6 2v8h-4v-7c0-2-2-2-2 0v7h-4V9Z",
  x: "m3 3 18 18h-5L3 3h5l13 18M21 3 3 21",
  tiktok: "M14 3v13a4 4 0 1 1-4-4M14 3c0 4 3 6 7 6",
} as const;

export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name]} /></svg>;
}
