import { isBuiltinExampleAssetUrl } from "./rich-text";

export type VideoSource = { provider: "file"; url: string } | { provider: "youtube"; videoId: string; start: number };
const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
function seconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Math.min(604800, Number(value));
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  return match ? Math.min(604800, Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0)) : 0;
}
export function videoSource(value: string): VideoSource | null {
  if (isBuiltinExampleAssetUrl(value) && value.endsWith(".mp4")) {
    return { provider: "file", url: value };
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (!youtubeHosts.has(url.hostname)) return { provider: "file", url: value };
    const parts = url.pathname.split("/").filter(Boolean);
    const videoId = /^(?:www\.)?youtu\.be$/.test(url.hostname) && parts.length === 1 ? parts[0] : url.pathname === "/watch" ? url.searchParams.get("v") : parts.length === 2 && ["embed", "shorts", "live"].includes(parts[0]) ? parts[1] : null;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    return { provider: "youtube", videoId, start: seconds(url.searchParams.get("start") ?? url.searchParams.get("t") ?? new URLSearchParams(url.hash.slice(1)).get("t")) };
  } catch { return null; }
}
