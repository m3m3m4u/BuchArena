import { NextResponse } from "next/server";
import { inferMediaKindFromMime } from "@/lib/social-publisher";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import {
  normalizeMediaMime,
  saveSocialMediaToWebdav,
  serializeMediaAsset,
} from "@/lib/social-publisher-db";

export const runtime = "nodejs";

const MAX_DIRECT_UPLOAD_BYTES = 40 * 1024 * 1024; // 40 MB (größere Videos laufen über upload-chunk)

function parseOptionalPositiveNumber(val: FormDataEntryValue | null): number | undefined {
  if (typeof val !== "string" || !val.trim()) return undefined;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

export async function POST(request: Request) {
  try {
    const account = await requirePublisherAccess();
    if (!account) {
      return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "Keine Datei übermittelt." }, { status: 400 });
    }

    if (file.size === 0) {
      return NextResponse.json({ message: "Die Datei ist leer." }, { status: 400 });
    }
    if (file.size > MAX_DIRECT_UPLOAD_BYTES) {
      return NextResponse.json(
        { message: "Direkt-Upload maximal 40 MB. Größere Videos bitte per Chunk-Upload senden." },
        { status: 400 },
      );
    }

    const mimeType = normalizeMediaMime(file.type, file.name);
    if (!inferMediaKindFromMime(mimeType)) {
      return NextResponse.json(
        { message: "Der Planer unterstützt JPG, PNG, MP4, MOV, M4V, WebM und MKV." },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { asset, videoConversion } = await saveSocialMediaToWebdav({
      ownerUsername: account.username,
      originalName: file.name,
      mimeType,
      buffer,
      width: parseOptionalPositiveNumber(formData.get("width")),
      height: parseOptionalPositiveNumber(formData.get("height")),
      durationSec: parseOptionalPositiveNumber(formData.get("durationSec")),
    });

    return NextResponse.json({
      media: serializeMediaAsset(asset),
      ...(videoConversion ? { videoConversion } : {}),
    });
  } catch (err) {
    console.error("[social-publisher] Media upload error:", err);
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Upload fehlgeschlagen." },
      { status: 500 },
    );
  }
}
