import "server-only";
import { unstable_rethrow } from "next/navigation";
import { youtubeDurationFromHtml } from "@/lib/schreibwerkstatt/domain/course-duration";
import { videoSource } from "@/lib/schreibwerkstatt/domain/video-source";
import type { LocalDraft } from "@/lib/schreibwerkstatt/domain/local-draft";
import type { Db } from "mongodb";
import { after } from "next/server";
import { logFailure } from "./diagnostics";

type DurationCache = Map<string, { until: number; value: Promise<number | null> }>;
const shared = globalThis as typeof globalThis & { courseVideoDurationCache?: DurationCache };
const localCache = shared.courseVideoDurationCache ??= new Map();

function cachedYoutubeDuration(id: string): Promise<number | null> {
  const previous = localCache.get(id);
  if (previous && previous.until > Date.now()) return previous.value;
  // Also retain public metadata during full reloads in development and deduplicate
  // concurrent catalogue/detail requests. Neither user data nor HTML is stored.
  if (localCache.size >= 1000) localCache.delete(localCache.keys().next().value!);
  const entry = { until: Date.now() + 60_000, value: Promise.resolve<number | null>(null) };
  entry.value = youtubeDuration(id).then(value => {
    entry.until = Date.now() + (value === null ? 60_000 : 86_400_000);
    return value;
  }, error => { localCache.delete(id); throw error; });
  localCache.set(id, entry);
  return entry.value;
}

async function youtubeDuration(videoId: string): Promise<number | null> {
  let duration: number | null = null;
  try {
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    // Fixed upstream: never fetch arbitrary author-supplied URLs on the server.
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, { signal: AbortSignal.timeout(8000), redirect: "error" });
    if (response.ok && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parts: string[] = [];
      let bytes = 0;
      try {
        while (bytes <= 4_000_000) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.length;
          if (bytes > 4_000_000) break;
          parts.push(decoder.decode(part.value, { stream: true }));
        }
        parts.push(decoder.decode());
        duration = youtubeDurationFromHtml(parts.join(""), videoId);
      } finally { await reader.cancel(); }
    } else { await response.body?.cancel(); }
  } catch (error) { unstable_rethrow(error); }
  return duration;
}

type StoredDuration = { _id: string; seconds: number | null; retryAfter: Date };
const refreshing = new Set<string>();

/** Rendering reads persisted numbers only. External requests run after the response. */
export async function resolveVideoDurations(db: Db, drafts: readonly LocalDraft[]): Promise<Map<string, number>> {
  const ids = [...new Set(drafts.flatMap(draft => draft.lessons.flatMap(lesson => lesson.blocks.flatMap(block => {
    if (block.type !== "video" || block.mediaId) return [];
    const source = videoSource(block.url);
    return source?.provider === "youtube" ? [source.videoId] : [];
  }))))];
  const durations = new Map<string, number>();
  if (!ids.length) return durations;
  const collection = db.collection<StoredDuration>("sw_video_durations");
  const stored = await collection.find({ _id: { $in: ids } }).toArray();
  for (const row of stored) if (row.seconds !== null && Number.isFinite(row.seconds) && row.seconds > 0 && row.seconds <= 604800) durations.set(`youtube:${row._id}`, row.seconds);
  const stale = ids.filter(id => !refreshing.has(id) && !stored.some(row => row._id === id && row.retryAfter > new Date())).slice(0, 8);
  if (stale.length) {
    stale.forEach(id => refreshing.add(id));
    after(async () => {
      try {
        // At most two concurrent requests and four batches per response.
        for (let index = 0; index < stale.length; index += 2) await Promise.all(stale.slice(index, index + 2).map(async id => {
          const seconds = await cachedYoutubeDuration(id);
          await collection.updateOne({ _id: id }, { $set: { seconds, retryAfter: new Date(Date.now() + (seconds === null ? 60_000 : 86_400_000)) } }, { upsert: true });
        }));
      } catch (error) { logFailure("video-duration", error); }
      finally { stale.forEach(id => refreshing.delete(id)); }
    });
  }
  return durations;
}
