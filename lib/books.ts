import type { ObjectId } from "mongodb";

export type CoAuthorEntry = {
  username: string;
  status: "pending" | "confirmed" | "declined";
  invitedAt: Date;
  confirmedAt?: Date;
};

export type BookExcerpt = {
  id: string;
  type: "text" | "mp3";
  title: string;
  /** Plain-text content (only for type "text") */
  content?: string;
  /** WebDAV file URL (only for type "mp3") */
  fileUrl?: string;
  createdAt: Date;
};

export type BookDocument = {
  _id?: ObjectId;
  ownerUsername: string;
  coverImageUrl: string;
  title: string;
  subtitle?: string;
  publicationYear: number;
  genre: string;
  ageFrom: number;
  ageTo: number;
  publisher: string;
  isbn: string;
  pageCount: number;
  language: string;
  description: string;
  buyLinks: string[];
  amazonAffiliateUrl?: string;
  amazonOverrideUrl?: string;
  presentationVideoUrl: string;
  presentationVideoInternal: boolean;
  excerpts: BookExcerpt[];
  coAuthors?: CoAuthorEntry[];
  isUnclaimed?: boolean;
  source?: "manual" | "imported";
  createdAt: Date;
};

export type CreateBookPayload = {
  ownerUsername?: string;
  coverImageUrl?: string;
  title?: string;
  subtitle?: string;
  publicationYear?: number;
  genre?: string;
  ageFrom?: number;
  ageTo?: number;
  publisher?: string;
  isbn?: string;
  pageCount?: number;
  language?: string;
  description?: string;
  buyLinks?: string[];
  amazonOverrideUrl?: string;
  presentationVideoUrl?: string;
  isUnclaimed?: boolean;
  source?: "manual" | "imported";
};

function stripTrailingUrlPunctuation(url: string): string {
  let result = url;
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (last === "," || last === ";") {
      result = result.slice(0, -1);
    } else if (last === ")") {
      const opens = (result.match(/\(/g) || []).length;
      const closes = (result.match(/\)/g) || []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
      } else {
        break;
      }
    } else {
      break;
    }
  }
  return result;
}

/**
 * Validiert und normalisiert eine einzelne Kauf-URL.
 * Gibt `null` zurück, wenn der Wert keine gültige HTTP(S)-URL ist.
 */
export function normalizeBuyLinkUrl(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/[\r\n\t]/.test(trimmed)) return null;
  if (/<\/?[a-z!]|<!--/i.test(trimmed)) return null;

  const fixed = trimmed
    .replace(/^ht{2,}p(s?):\/\//i, "http$1://")
    .replace(/^www\.\s+/i, "www.");

  if (/\s/.test(fixed)) return null;
  if (/^[a-z][a-z0-9+-]*:/i.test(fixed) && !/^https?:\/\//i.test(fixed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(fixed) ? fixed : `https://${fixed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (!parsed.hostname.includes(".")) return null;

  const labels = parsed.hostname.split(".");
  if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
    return null;
  }

  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,}|xn--[a-z0-9-]{2,})$/i.test(tld)) {
    return null;
  }

  return candidate;
}

/**
 * Extrahiert eine oder mehrere gültige Kauf-URLs aus einer Eingabezeile
 * (z. B. mit vorangestelltem Label oder zusammengeklebten URLs).
 */
export function extractBuyLinksFromEntry(entry: string): string[] {
  if (typeof entry !== "string") return [];
  const trimmed = entry.trim();
  if (!trimmed || /<\/?[a-z!]|<!--/i.test(trimmed)) return [];

  const normalized = trimmed
    .replace(/ht{2,}p(s?):\/\//gi, "http$1://")
    .replace(/\bwww\.\s+([a-z0-9-]+\.[a-z]{2,})/gi, "www.$1");

  if (/https?:\/\//i.test(normalized)) {
    const separated = normalized.replace(/(?<=[^\s=?&"'])(?=https?:\/\/)/gi, " ");
    const matches = separated.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
    const results: string[] = [];
    for (const rawMatch of matches) {
      const cleaned = stripTrailingUrlPunctuation(rawMatch);
      const valid = normalizeBuyLinkUrl(cleaned);
      if (valid) results.push(valid);
    }
    return results;
  }

  if (!/\s/.test(normalized)) {
    const direct = normalizeBuyLinkUrl(normalized);
    return direct ? [direct] : [];
  }

  const wwwMatches =
    normalized.match(/www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/[^\s<>"']*)?/gi) ?? [];
  const results: string[] = [];
  for (const rawMatch of wwwMatches) {
    const cleaned = stripTrailingUrlPunctuation(rawMatch);
    const valid = normalizeBuyLinkUrl(cleaned);
    if (valid) results.push(valid);
  }
  return results;
}

/**
 * Bereinigt und dedupliziert eine Liste von Kauf-URLs.
 */
export function sanitizeBuyLinks(buyLinks: string[] | undefined, maxCount = 20): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of buyLinks ?? []) {
    for (const url of extractBuyLinksFromEntry(entry)) {
      if (!seen.has(url)) {
        seen.add(url);
        result.push(url);
        if (result.length >= maxCount) {
          return result;
        }
      }
    }
  }
  return result;
}

export const DEFAULT_AMAZON_PARTNER_TAG = "erklaerung-21";

export function getAmazonPartnerTag(): string {
  const envTag =
    typeof process !== "undefined" ? process.env?.AMAZON_PARTNER_TAG?.trim() : "";
  return envTag || DEFAULT_AMAZON_PARTNER_TAG;
}

export function extractAmazonAsin(pathname: string): string | null {
  const match = pathname.match(
    /(?:\/dp\/(?:product\/)?|\/gp\/product\/|\/gp\/aw\/d\/|\/exec\/obidos\/ASIN\/)([A-Z0-9]{10})(?:[/?#]|$)/i,
  );
  return match ? match[1].toUpperCase() : null;
}

export function toAmazonAffiliateUrl(rawUrl: string, tag = getAmazonPartnerTag()): string {
  const normalized = normalizeBuyLinkUrl(rawUrl);
  if (!normalized) return rawUrl;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return rawUrl;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== "amazon.de" && !hostname.endsWith(".amazon.de")) {
    return normalized;
  }

  const asin = extractAmazonAsin(parsed.pathname);
  if (asin) {
    return `https://www.amazon.de/dp/${asin}?tag=${encodeURIComponent(tag)}`;
  }

  if (hostname === "smile.amazon.de") {
    parsed.hostname = "www.amazon.de";
  }
  for (const param of ["linkCode", "linkId", "ascsubtag", "creative", "creativeASIN"]) {
    parsed.searchParams.delete(param);
  }
  parsed.searchParams.set("tag", tag);
  return parsed.toString();
}

export function isAmazonLink(url: string): boolean {
  const normalizedUrl = extractBuyLinksFromEntry(url)[0];
  if (!normalizedUrl) return false;
  try {
    const hostname = new URL(normalizedUrl).hostname.toLowerCase();
    return (
      hostname.includes("amazon") ||
      hostname.includes("amzn.to") ||
      hostname.includes("amzn.eu") ||
      hostname.includes("amzlinks.")
    );
  } catch {
    return false;
  }
}

export function getFirstAmazonLink(buyLinks: string[] | undefined): string {
  return sanitizeBuyLinks(buyLinks).find((link) => isAmazonLink(link)) ?? "";
}

export function getAllAmazonLinks(buyLinks: string[] | undefined): string[] {
  return sanitizeBuyLinks(buyLinks).filter((link) => isAmazonLink(link));
}

export function applyAmazonOverride(
  buyLinks: string[] | undefined,
  amazonOverrideUrl?: string,
  tag = getAmazonPartnerTag(),
): string[] {
  const links = sanitizeBuyLinks(buyLinks);
  const normalizedOverride = normalizeBuyLinkUrl(amazonOverrideUrl ?? "");
  const override = normalizedOverride ? toAmazonAffiliateUrl(normalizedOverride, tag) : null;

  let combined: string[];
  if (!override) {
    combined = links.map((link) => toAmazonAffiliateUrl(link, tag));
  } else {
    let replaced = false;
    const updatedLinks = links.map((link) => {
      if (!replaced && isAmazonLink(link)) {
        replaced = true;
        return override;
      }
      return toAmazonAffiliateUrl(link, tag);
    });
    combined = replaced ? updatedLinks : [...updatedLinks, override];
  }

  const seen = new Set<string>();
  return combined.filter((link) => {
    if (seen.has(link)) return false;
    seen.add(link);
    return true;
  });
}
