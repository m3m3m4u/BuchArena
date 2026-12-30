import { NextResponse } from "next/server";
import { openPublisherStream } from "@/lib/social-publisher-stream";
import { ObjectId } from "mongodb";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";
import { verifyMediaAccessParams } from "@/lib/social-publisher-crypto";
import {
  deleteWebdavAssetSafe,
  getSocialMediaCollection,
  getSocialPostsCollection,
  objectIdMatchVariants,
  type SocialMediaAssetDoc,
} from "@/lib/social-publisher-db";
import { getWebdavClient } from "@/lib/webdav-storage";

export const runtime = "nodejs";

const MAX_RANGE_CHUNK = 4 * 1024 * 1024;

async function authorizeAndLoadAsset(
  request: Request,
  id: string,
): Promise<{ asset: SocialMediaAssetDoc; isSignedMetaRequest: boolean } | NextResponse> {
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ message: "Ungültige Medien-ID." }, { status: 400 });
  }

  const url = new URL(request.url);
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  const hasValidSignature = verifyMediaAccessParams(id, exp, sig);

  const mediaCol = await getSocialMediaCollection();
  const asset = await mediaCol.findOne({ _id: new ObjectId(id) });
  if (!asset) {
    return NextResponse.json({ message: "Datei nicht gefunden." }, { status: 404 });
  }

  if (!hasValidSignature) {
    const account = await requirePublisherAccess();
    if (!account || account.username !== asset.ownerUsername) {
      return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
    }
  }

  return { asset, isSignedMetaRequest: hasValidSignature };
}

async function handleStreamOrHead(
  request: Request,
  id: string,
  headOnly: boolean,
): Promise<Response> {
  const authResult = await authorizeAndLoadAsset(request, id);
  if (authResult instanceof NextResponse) return authResult;

  const { asset, isSignedMetaRequest } = authResult;
  const client = getWebdavClient();

  let totalSize = asset.size;
  try {
    const stat = (await client.stat(asset.remotePath, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    })) as { size?: number };
    if (typeof stat?.size === "number" && stat.size > 0) {
      totalSize = stat.size;
    }
  } catch {
    return NextResponse.json({ message: "Datei auf WebDAV nicht gefunden." }, { status: 404 });
  }

  const cacheControl = isSignedMetaRequest ? "public, max-age=3600" : "private, max-age=300";
  const baseHeaders: Record<string, string> = {
    "Content-Type": asset.mimeType || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "Content-Disposition": "inline",
  };

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number.parseInt(match[1], 10);
      const reqEnd = match[2] ? Number.parseInt(match[2], 10) : undefined;
      if (start >= totalSize || (reqEnd !== undefined && reqEnd < start)) {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${totalSize}` },
        });
      }
      const end = Math.min(reqEnd ?? start + MAX_RANGE_CHUNK - 1, totalSize - 1);
      const chunkLength = end - start + 1;

      const headers = {
        ...baseHeaders,
        "Content-Length": String(chunkLength),
        "Content-Range": `bytes ${start}-${end}/${totalSize}`,
      };

      if (headOnly) {
        return new Response(null, { status: 206, headers });
      }

      try {
        const stream = await openPublisherStream(asset.remotePath, request.signal, `bytes=${start}-${end}`);
        return new Response(stream, { status: 206, headers });
      } catch (err) {
        console.error("[publisher/media] Stream-Fehler:", err);
        return NextResponse.json({ message: "Medium konnte nicht geladen werden." }, { status: 502 });
      }
    }
  }

  const headers = {
    ...baseHeaders,
    "Content-Length": String(totalSize),
  };

  if (headOnly) {
    return new Response(null, { status: 200, headers });
  }

  try {
    const stream = await openPublisherStream(asset.remotePath, request.signal);
    return new Response(stream, { status: 200, headers });
  } catch (err) {
    console.error("[publisher/media] Stream-Fehler:", err);
    return NextResponse.json({ message: "Medium konnte nicht geladen werden." }, { status: 502 });
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleStreamOrHead(request, id, false);
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleStreamOrHead(request, id, true);
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const account = await requirePublisherAccess();
  if (!account) {
    return NextResponse.json({ message: "Kein Zugriff." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!ObjectId.isValid(id)) {
    return NextResponse.json({ message: "Ungültige Medien-ID." }, { status: 400 });
  }

  const mediaId = new ObjectId(id);
  const mediaCol = await getSocialMediaCollection();
  const asset = await mediaCol.findOne({
    _id: mediaId,
    ownerUsername: account.username,
  });

  if (!asset) {
    return NextResponse.json({ message: "Datei nicht gefunden." }, { status: 404 });
  }

  const postsCol = await getSocialPostsCollection();
  const idVariants = objectIdMatchVariants(mediaId);
  const activeUsage = await postsCol.countDocuments({
    ownerUsername: account.username,
    status: { $in: ["scheduled", "publishing"] },
    $or: [
      { "items.mediaId": { $in: idVariants } },
      { coverMediaId: { $in: idVariants as ObjectId[] } },
    ],
  });

  if (activeUsage > 0) {
    return NextResponse.json(
      {
        message:
          "Diese Datei wird noch von einem geplanten oder laufenden Beitrag verwendet und kann erst nach dessen Abschluss oder Stornierung gelöscht werden.",
      },
      { status: 409 },
    );
  }

  await deleteWebdavAssetSafe(asset.remotePath);
  await mediaCol.deleteOne({ _id: mediaId, ownerUsername: account.username });

  return NextResponse.json({ message: "Datei dauerhaft von WebDAV gelöscht." });
}
