import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";

const socialIcons = { website: "globe", youtube: "youtube", instagram: "instagram", linkedin: "linkedin", x: "x", tiktok: "tiktok" } as const;
export function CreatorSocialLinks({ links, labels }: { links: Record<string, string>; labels: Dictionary["creator"] }) {
  return <div className="social-links" aria-label={labels.socials}>{Object.entries(socialIcons).map(([key, icon]) => links[key] ? <a key={key} href={links[key]} target="_blank" rel="noopener noreferrer" aria-label={labels[key as keyof typeof socialIcons]}><Icon name={icon} /></a> : null)}</div>;
}
