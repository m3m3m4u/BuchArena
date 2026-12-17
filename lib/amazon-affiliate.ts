import {
  getAmazonPartnerTag,
  normalizeBuyLinkUrl,
  sanitizeBuyLinks,
  toAmazonAffiliateUrl,
} from "./books";

const SHORTLINK_HOSTS = new Set([
  "amzn.eu",
  "www.amzn.eu",
  "amzn.to",
  "www.amzn.to",
  "link.amazon",
  "amzlinks.in",
]);

const ALLOWED_AMAZON_TARGET_TLDS = [
  "de",
  "at",
  "ch",
  "com",
  "fr",
  "co.uk",
  "it",
  "es",
  "nl",
  "pl",
  "se",
];

function isAllowedAmazonTargetHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_AMAZON_TARGET_TLDS.some(
    (tld) => host === `amazon.${tld}` || host.endsWith(`.amazon.${tld}`),
  );
}

function isGermanAmazonHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "amazon.de" || host.endsWith(".amazon.de");
}

function isAllowedRedirectHop(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return SHORTLINK_HOSTS.has(host) || isAllowedAmazonTargetHost(host);
}

export function isAmazonShortlink(url: string): boolean {
  const normalized = normalizeBuyLinkUrl(url);
  if (!normalized) return false;
  try {
    const host = new URL(normalized).hostname.toLowerCase();
    return SHORTLINK_HOSTS.has(host);
  } catch {
    return false;
  }
}

export async function resolveAmazonShortlink(
  rawUrl: string,
  options?: { timeoutMs?: number; maxHops?: number; fetchImpl?: typeof fetch },
): Promise<string | null> {
  const normalized = normalizeBuyLinkUrl(rawUrl);
  if (!normalized || !isAmazonShortlink(normalized)) {
    return null;
  }

  const timeoutMs = options?.timeoutMs ?? 5000;
  const maxHops = options?.maxHops ?? 5;
  const fetchImpl = options?.fetchImpl ?? fetch;

  let current = normalized;

  for (let hop = 0; hop < maxHops; hop++) {
    let parsedCurrent: URL;
    try {
      parsedCurrent = new URL(current);
    } catch {
      return null;
    }

    if (!isAllowedRedirectHop(parsedCurrent.hostname)) {
      return null;
    }

    let response: Response;
    try {
      response = await fetchImpl(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      return null;
    }

    await response.body?.cancel().catch(() => {});

    if (response.status < 300 || response.status >= 400) {
      return null;
    }

    const location = response.headers.get("location");
    if (!location) {
      return null;
    }

    let nextUrl: URL;
    try {
      nextUrl = new URL(location, current);
    } catch {
      return null;
    }

    if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
      return null;
    }

    if (!isAllowedRedirectHop(nextUrl.hostname)) {
      return null;
    }

    const nextHref = nextUrl.toString();
    if (isAllowedAmazonTargetHost(nextUrl.hostname)) {
      return nextHref;
    }

    current = nextHref;
  }

  return null;
}

export async function affiliatizeAmazonUrl(
  rawUrl: string,
  options?: { tag?: string; resolveShortlinks?: boolean; fetchImpl?: typeof fetch },
): Promise<string> {
  const normalized = normalizeBuyLinkUrl(rawUrl);
  if (!normalized) return rawUrl;

  const tag = options?.tag ?? getAmazonPartnerTag();

  if (isAmazonShortlink(normalized) && options?.resolveShortlinks !== false) {
    const resolved = await resolveAmazonShortlink(normalized, {
      fetchImpl: options?.fetchImpl,
    });
    if (resolved) {
      try {
        const resolvedHost = new URL(resolved).hostname;
        if (isGermanAmazonHost(resolvedHost)) {
          return toAmazonAffiliateUrl(resolved, tag);
        }
      } catch {
        // Fallback to normalized shortlink
      }
    }
    return normalized;
  }

  return toAmazonAffiliateUrl(normalized, tag);
}

export async function affiliatizeBuyLinks(
  buyLinks: string[] | undefined,
  options?: { tag?: string; maxCount?: number; fetchImpl?: typeof fetch },
): Promise<string[]> {
  const maxCount = options?.maxCount ?? 20;
  const links = sanitizeBuyLinks(buyLinks, maxCount);
  const processed = await Promise.all(
    links.map((link) => affiliatizeAmazonUrl(link, options)),
  );

  const seen = new Set<string>();
  return processed.filter((link) => {
    if (seen.has(link)) return false;
    seen.add(link);
    return true;
  });
}
