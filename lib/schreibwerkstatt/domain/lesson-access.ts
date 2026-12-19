import type { LessonInput, VideoInput } from "./lesson-input";
import { videoSource } from "./video-source";

export function isPublicYouTubeVideo(block: LessonInput): block is VideoInput {
  return block.type === "video" && !block.mediaId && videoSource(block.url)?.provider === "youtube";
}

export function hasPublicYouTubeVideos(lesson: { blocks: LessonInput[] }): boolean {
  return lesson.blocks.some(isPublicYouTubeVideo);
}

/** YouTube embeds are always public; accompanying author material stays protected. */
export function publicLessonBlocks(lesson: { isPreview: boolean; blocks: LessonInput[] }): LessonInput[] {
  if (lesson.isPreview) return lesson.blocks;
  return lesson.blocks.filter(isPublicYouTubeVideo).map(({ id, title, url }) => ({ id, type: "video", title, url, transcript: "" }));
}
