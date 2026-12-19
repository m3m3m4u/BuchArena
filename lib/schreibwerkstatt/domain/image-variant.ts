export const imageThumbnailSizes = [64, 128, 160, 240, 320] as const;
export const imageDeviceSizes = [480, 640, 800, 960, 1280, 1600] as const;
export const imageWidths = [...imageThumbnailSizes, ...imageDeviceSizes] as const;
export type ImageWidth = typeof imageWidths[number];
export function isImageWidth(width: number): width is ImageWidth { return imageWidths.some(value => value === width); }

/** Same-origin URLs keep session cookies and all media access checks intact. */
export function coverImageLoader({ src, width }: { src: string; width: number }): string {
  const [path, query] = src.split("?");
  const params = new URLSearchParams(query);
  params.set("w", String(imageWidths.find(value => value >= width) ?? 1600));
  return `${path}?${params}`;
}
