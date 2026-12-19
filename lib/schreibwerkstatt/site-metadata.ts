import type { Metadata } from "next";
import { siteOrigin } from "./domain/site-url";

export function publicPageMetadata(
  path: string,
  title: string,
  description: string,
  image?: string,
  _locale?: string,
  index = true,
): Metadata {
  const origin = siteOrigin();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullPath = normalizedPath.startsWith("/schreibwerkstatt")
    ? normalizedPath
    : `/schreibwerkstatt${normalizedPath === "/" ? "" : normalizedPath}`;
  const url = `${origin}${fullPath}`;
  const ogImage = image ? (image.startsWith("http") ? image : `${origin}${image}`) : `${origin}/logo.png`;

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      title,
      description,
      url,
      siteName: "BuchArena Schreibwerkstatt",
      locale: "de_DE",
      type: "website",
      images: [{ url: ogImage }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}
