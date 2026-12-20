import type { DraftLesson } from "./local-draft";
import type { VideoInput } from "./lesson-input";
import { videoSource } from "./video-source";

export type DurationEstimate = { minutes: number; unknownVideos: number };
export const readingWordsPerMinute = 200;
export const unknownVideoSeconds = 300;
const questionSeconds = { singleChoice: 60, multipleChoice: 60, match: 90, sort: 90, cloze: 90, shortAnswer: 60, trueFalse: 45, freeText: 180, numeric: 120, errorCorrection: 120, categorize: 90, imageLabel: 60, imageHotspot: 60 } as const;

export function estimateQuestionSeconds(question: DraftLesson["questions"][number]): number {
  switch (question.type) {
    case "trueFalse": return 45 + Math.max(0, question.statements.length - 2) * 20;
    case "imageHotspot": return 60 + Math.max(0, question.areas.length - 1) * 30;
    case "categorize": return 90 + Math.max(0, question.items.length - 2) * 20;
    case "imageLabel": return 60 + Math.max(0, question.markers.length - 1) * 30;
    case "freeText": return 180 + Math.max(0, (question.subQuestions?.length ?? 1) - 1) * 120;
    case "cloze": return 90 + Math.max(0, (question.items?.length ?? 1) - 1) * 60;
    default: return questionSeconds[question.type];
  }
}

function documentText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const node = value as { type?: string; text?: string; content?: unknown[] };
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  return (node.content?.map(documentText).join("") ?? "") + (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock" ? "\n" : "");
}

export function videoDurationKey(block: VideoInput): string {
  if (block.mediaId) return `media:${block.mediaId}`;
  const source = videoSource(block.url);
  return source?.provider === "youtube" ? `youtube:${source.videoId}` : block.url;
}

/** Reading and answering are estimates; video runtimes are measured where available.
 * A transcript is an alternative to watching, so it must not be counted twice.
 */
export function estimateCourseDuration(lessons: readonly Pick<DraftLesson, "blocks" | "questions">[], durations: ReadonlyMap<string, number> = new Map()): DurationEstimate {
  let seconds = 0;
  let unknownVideos = 0;
  for (const lesson of lessons) {
    for (const block of lesson.blocks) {
      const text = block.type === "richText" ? documentText(block.document) : block.type === "image" ? block.caption : block.type === "pdf" ? block.description : "";
      seconds += (text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0) / readingWordsPerMinute * 60;
      if (block.type !== "video" || (!block.mediaId && !videoSource(block.url))) continue;
      const runtime = durations.get(videoDurationKey(block)) ?? block.durationSeconds;
      const source = block.mediaId ? null : videoSource(block.url);
      if (runtime !== undefined && Number.isFinite(runtime) && runtime > 0) seconds += Math.max(0, runtime - (source?.provider === "youtube" ? source.start : 0));
      else { seconds += unknownVideoSeconds; unknownVideos++; }
    }
    for (const question of lesson.questions) seconds += estimateQuestionSeconds(question);
  }
  return { minutes: Math.ceil(seconds / 60), unknownVideos };
}

/** Only the requested video's own metadata is accepted, never recommendations. */
export function youtubeDurationFromHtml(html: string, videoId: string): number | null {
  const details = html.match(/"videoDetails"\s*:\s*\{\s*"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"[\s\S]{0,10000}?"lengthSeconds"\s*:\s*"(\d+)"/);
  const seconds = details?.[1] === videoId ? Number(details[2]) : 0;
  return seconds > 0 && seconds <= 604800 ? seconds : null;
}
