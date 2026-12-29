import { NextRequest, NextResponse } from "next/server";
import { getServerAccount } from "@/lib/server-auth";

const ALLOWED_HOSTS = [
  "pixabay.com",
  "cdn.pixabay.com",
  "i.ibb.co",
  "covers.openlibrary.org",
  "media-amazon.com",
  "images-na.ssl-images-amazon.com",
];

function isAllowedImageUrl(url: URL): boolean {
  return url.protocol === "https:" && !url.port && !url.username && !url.password &&
    ALLOWED_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith("." + host));
}

/** Proxy für externe Bild-URLs (z. B. Pixabay und Buchcover).
 *  Nur authentifizierte Nutzer dürfen diese Route nutzen.
 *  Es sind nur URLs von explizit erlaubten Hosts zulässig (kein SSRF). */
export async function GET(req: NextRequest) {
  const account = await getServerAccount();
  if (!account) return NextResponse.json({ message: "Nicht angemeldet." }, { status: 401 });

  const raw = req.nextUrl.searchParams.get("url") ?? "";
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return NextResponse.json({ message: "Ungültige URL." }, { status: 400 });
  }

  if (!isAllowedImageUrl(parsed)) {
    return NextResponse.json({ message: "Host nicht erlaubt." }, { status: 403 });
  }

  try {
    const signal = AbortSignal.timeout(10_000);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const upstream = await fetch(parsed, {
        headers: { "User-Agent": "BuchArena/1.0" },
        cache: "no-store",
        redirect: "manual",
        signal,
      });
      const location = upstream.headers.get("location");
      if (upstream.status >= 300 && upstream.status < 400 && location) {
        await upstream.body?.cancel();
        parsed = new URL(location, parsed);
        if (!isAllowedImageUrl(parsed)) break;
        continue;
      }
      if (!upstream.ok) break;

      const contentType = upstream.headers.get("content-type") ?? "image/jpeg";
      if (!contentType.startsWith("image/") || contentType.startsWith("image/svg+xml")) {
        await upstream.body?.cancel();
        return NextResponse.json({ message: "Kein unterstütztes Bild." }, { status: 400 });
      }
      const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
      const contentLength = Number(upstream.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_IMAGE_BYTES) {
        await upstream.body?.cancel();
        return NextResponse.json({ message: "Bild ist zu groß (max. 15 MB)." }, { status: 413 });
      }
      const data = await upstream.arrayBuffer();
      if (data.byteLength > MAX_IMAGE_BYTES) {
        return NextResponse.json({ message: "Bild ist zu groß (max. 15 MB)." }, { status: 413 });
      }
      return new NextResponse(data, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    }
  } catch {
    // Ein nicht erreichbarer Bildhost wird wie eine fehlgeschlagene Weiterleitung behandelt.
  }
  return NextResponse.json({ message: "Bild konnte nicht geladen werden." }, { status: 502 });
}
