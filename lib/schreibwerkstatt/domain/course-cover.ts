import { z } from "zod";

export const coverCropSchema = z.object({
  x: z.number().finite().min(0).max(100),
  y: z.number().finite().min(0).max(100),
  zoom: z.number().finite().min(1).max(3),
}).strict();
export type CoverCrop = z.infer<typeof coverCropSchema>;
export const defaultCoverCrop: CoverCrop = { x: 50, y: 50, zoom: 1 };
export function coverImageStyle(crop: CoverCrop = defaultCoverCrop) {
  const position = `${crop.x}% ${crop.y}%`;
  return { objectPosition: position, transform: `scale(${crop.zoom})`, transformOrigin: position };
}
