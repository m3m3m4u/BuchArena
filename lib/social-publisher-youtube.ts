import { getWebdavClient } from "./webdav-storage";
import { encryptSecret } from "./social-publisher-crypto";
import { getSocialAccountsCollection } from "./social-publisher-db";
import type { YouTubeOptions } from "./social-publisher";
import type { SocialMediaAssetDoc } from "./social-publisher-db";

export const youtubeScopes = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];
export const youtubeNonce = "social_youtube_oauth_nonce";
export const youtubePendingSelection = "social_youtube_pending_channel";
export const youtubeCallback = "/api/social-media/publisher/youtube/callback";

export class YouTubeReconnectError extends Error {}

export function youtubeAuthUrl(state: string, redirectUri: string) {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  if (!clientId || !process.env.YOUTUBE_CLIENT_SECRET?.trim()) return null;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code",
    access_type: "offline", prompt: "consent select_account", scope: youtubeScopes.join(" "), state,
  }).toString();
  return url;
}

async function tokens(params: Record<string, string>) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.YOUTUBE_CLIENT_ID?.trim() || "",
      client_secret: process.env.YOUTUBE_CLIENT_SECRET?.trim() || "",
      ...params,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  if (result.error === "invalid_grant") throw new YouTubeReconnectError("Bitte den YouTube-Kanal erneut verbinden.");
  if (!response.ok || !result.access_token) throw new Error("Google-Anmeldung fehlgeschlagen.");
  return result as { access_token: string; refresh_token?: string; scope?: string };
}

export async function connectYouTube(code: string, redirectUri: string) {
  const token = await tokens({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
  if (!token.refresh_token || !youtubeScopes.every(scope => token.scope?.split(" ").includes(scope))) {
    throw new Error("Bitte den Kanal erneut verbinden und beide YouTube-Berechtigungen erteilen.");
  }
  const response = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=50&fields=items(id,snippet(title))", {
    headers: { Authorization: "Bearer " + token.access_token },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("YouTube-Kanal konnte nicht abgerufen werden. API und Berechtigungen prüfen.");
  const channels = (await response.json()).items as Array<{ id?: string; snippet?: { title?: string } }> | undefined;
  const choices = (channels ?? []).filter((channel) => channel.id && channel.snippet?.title)
    .map((channel) => ({ id: String(channel.id), name: String(channel.snippet!.title) }));
  if (!choices.length) throw new Error("Für dieses Google-Konto wurde kein YouTube-Kanal gefunden.");
  return { channels: choices, refreshToken: token.refresh_token };
}

export async function saveYouTubeChannel(username: string, refreshToken: string, channel: { id: string; name: string }) {
  const accounts = await getSocialAccountsCollection();
  const now = new Date();
  await accounts.updateOne({ ownerUsername: username, platform: "youtube", externalAccountId: channel.id }, {
    $set: { username: channel.name, displayName: channel.name, authProvider: "google", encryptedAccessToken: encryptSecret(refreshToken), scopes: youtubeScopes, status: "active", lastError: null, updatedAt: now },
    $setOnInsert: { createdAt: now },
  }, { upsert: true });
}

export async function uploadYouTubeVideo(
  refreshToken: string, media: SocialMediaAssetDoc, options: YouTubeOptions, description: string,
  openStream = () => getWebdavClient().createReadStream(media.remotePath),
) {
  const { access_token } = await tokens({ grant_type: "refresh_token", refresh_token: refreshToken });
  const { title, ...status } = options;
  const session = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + access_token, "Content-Type": "application/json",
      "X-Upload-Content-Type": media.mimeType, "X-Upload-Content-Length": String(media.size),
    },
    body: JSON.stringify({ snippet: { title, description }, status }),
    signal: AbortSignal.timeout(30_000),
  });
  const location = session.headers.get("location");
  if (session.status === 401) throw new YouTubeReconnectError("Bitte den YouTube-Kanal erneut verbinden.");
  let uploadOrigin = "";
  try {
    uploadOrigin = location ? new URL(location).origin : "";
  } catch {
    uploadOrigin = "";
  }
  if (!session.ok || !location || uploadOrigin !== "https://www.googleapis.com") {
    throw new Error("YouTube-Upload nicht gestartet. Berechtigungen, Kontingent und Videodaten prüfen (" + session.status + ").");
  }
  const stream = openStream();
  try {
    const init: RequestInit & { duplex: "half" } = {
      method: "PUT", duplex: "half", redirect: "error",
      headers: { "Content-Type": media.mimeType, "Content-Length": String(media.size) },
      body: stream as unknown as BodyInit,
      signal: AbortSignal.timeout(10 * 60_000),
    };
    const upload = await fetch(location, init);
    if (!upload.ok) throw new Error("YouTube-Upload fehlgeschlagen (" + upload.status + ").");
    const video = await upload.json();
    if (!video.id || ["failed", "rejected"].includes(video.status?.uploadStatus)) throw new Error("YouTube hat das Video nicht angenommen.");
    return {
      remoteMediaId: String(video.id), remotePermalink: "https://www.youtube.com/watch?v=" + encodeURIComponent(video.id),
      youtubePrivacy: video.status?.privacyStatus ?? "unknown",
    };
  } catch (err) {
    if (typeof (stream as { destroy?: () => void })?.destroy === "function") {
      (stream as { destroy: () => void }).destroy();
    }
    throw err;
  }
}
